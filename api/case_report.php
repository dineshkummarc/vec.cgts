<?php
/* ============================================================
   api/case_report.php — การดำเนินการของนิติกรผู้ดำเนินการ + สายรายงาน
   POST { action, case_id, note?, file_count? }
     action = 'return'     → นิติกรเกษียนกลับให้ ผอ.กลุ่ม ทบทวน (ปลดล็อกการเปลี่ยนนิติกร)
     action = 'report'     → นิติกรรายงานผลการดำเนินการ (ข้อความ/แนบไฟล์)
     action = 'forward_up' → ผอ.กลุ่ม เกษียนรายงานผลถึง ผอ.สำนัก ผ่านธุรการ
     action = 'revise'     → ผอ.กลุ่ม ส่งรายงานกลับให้แก้ไข { note, lawyer_id?, file_ids? } (ค่าเริ่มต้น = นิติกรคนเดิม)
     action = 'boss_external' → ผอ.สำนัก ส่งรายงานให้หน่วยงานภายนอก { agency, note, file_ids? } (ส่งto หัวหน้าธุรการ)
     action = 'boss_return'   → ผอ.สำนัก ส่งกลับให้นิติกรแก้ไขโดยตรง { note, file_ids? }
     action = 'hs_dispatch' / 'hs_signed' / 'hs_returned' → หัวหน้าธุรการ: ส่งเอกสารออก / บันทึกการลงนาม / ถูกตีกลับ → นิติกร
     action = 'co_split'   → ผอ.กลุ่มร่วมดำเนินการ แยกเป็นsubjectย่อยของกลุ่มตน { group? }
   ============================================================ */
require_once __DIR__ . '/_common.php';

$auth   = require_auth();
$db     = getDB();

/* ── GET ?action=clerks — รายชื่อเจ้าหน้าที่ธุรการ (clerk) ทั้งระบบ ── */
if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'clerks') {
    $hasGM = (bool)$db->query("SHOW TABLES LIKE 'group_members'")->fetchColumn();
    // เป็น clerk ถ้าบทบาทตนเอง=clerk หรือ *กลุ่มใดกลุ่มหนึ่ง* ที่สังกัดมีบทบาท clerk
    $groupClerk = $hasGM
        ? "EXISTS(SELECT 1 FROM group_members gm JOIN group_roles gr ON gr.group_id = gm.group_id WHERE gm.user_id = u.id AND gr.role='clerk')"
        : "EXISTS(SELECT 1 FROM group_roles gr JOIN `groups` g ON g.id = gr.group_id WHERE g.name = u.group_name AND gr.role='clerk')";
    $rows = $db->query(
        "SELECT u.id, u.display_name, u.group_name, u.officer_id, u.role,
                ($groupClerk) AS is_group_clerk
         FROM users u WHERE u.active = 1 ORDER BY u.group_name, u.display_name"
    )->fetchAll();
    $clerks = array_values(array_filter($rows, fn($u) => $u['role'] === 'clerk' || (int)$u['is_group_clerk'] === 1));
    json_out($clerks);
}

/* ── GET ?action=recipients — รายชื่อปลายทางหนังสือส่ง (ผู้บริหารระดับสูง + หน่วยงานภายนอก) ── */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (($_GET['action'] ?? '') !== 'recipients') err('Method not allowed', 405);
    $execs = $db->query("SELECT display_name FROM users
        WHERE role IN ('secretary','deputy_secretary') AND active=1
        ORDER BY role='secretary' DESC, display_name")->fetchAll(PDO::FETCH_COLUMN);
    try {
        $agencies = $db->query("SELECT name FROM lookup_items
            WHERE category='external_agency' AND active=1
            ORDER BY sort_order, name")->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable) { $agencies = []; }
    json_out(['executives' => $execs, 'agencies' => $agencies]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);

$body   = json_decode(file_get_contents('php://input'), true) ?? [];
$action = $body['action'] ?? '';
$caseId = trim($body['case_id'] ?? '');
if ($caseId === '') err('ต้องระบุ case_id');

$cs = $db->prepare("SELECT * FROM cases WHERE id = ?");
$cs->execute([$caseId]);
$case = $cs->fetch();
if (!$case) err('ไม่พบสำนวน', 404);

$caseCols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);

// ชื่อผู้กระทำ
$un = $db->prepare("SELECT display_name FROM users WHERE id = ?");
$un->execute([$auth['id']]);
$actorName = $un->fetchColumn() ?: 'ผู้ใช้';

$thMonth = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')];
$moment  = date('j') . ' ' . $thMonth . ' ' . (date('Y') + 543);

function addEvent(PDO $db, string $caseId, string $title, string $actor, string $moment, string $detail, string $icon): void {
    $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id = ?');
    $maxOrd->execute([$caseId]);
    $ord = $maxOrd->fetchColumn();
    $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order, started_at)
                  VALUES (?,?,?,?,?, 'done', ?, ?, NOW())")
       ->execute([$caseId, $title, $actor, $moment, $detail, $icon, $ord]);
}

function notifyUser(PDO $db, $userId, string $caseId, string $type, string $title, string $body): void {
    if (!$userId) return;
    $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
       ->execute([(int)$userId, $caseId, $type, $title, $body]);
}

// ผอ.กลุ่ม = หัวหน้ากลุ่ม (leader_id) ของกลุ่มที่ได้รับมอบหมาย
function groupLeaderUserId(PDO $db, ?string $groupName) {
    if (!$groupName) return null;
    try {
        $s = $db->prepare("SELECT leader_id FROM `groups` WHERE name = ? LIMIT 1");
        $s->execute([$groupName]);
        return $s->fetchColumn() ?: null;
    } catch (Throwable) { return null; }
}

$subjShort = mb_substr($case['subject'] ?? $caseId, 0, 50);

/* ── นิติกรเกษียนกลับให้ ผอ.กลุ่ม ทบทวน ── */
if ($action === 'return') {
    $note = trim($body['note'] ?? '');
    if (mb_strlen($note) < 3) err('กรุณาระบุข้อความเกษียนกลับอย่างน้อย 3 ตัวอักษร', 422);
    addEvent($db, $caseId, 'เกษียนกลับ ผอ.กลุ่ม', $actorName, $moment, $note, 'flag');
    // ปลดล็อกให้ ผอ.กลุ่ม เปลี่ยนนิติกร/แก้ข้อสั่งการได้อีก
    if (in_array('lawyer_sent_at', $caseCols)) {
        $db->prepare("UPDATE cases SET lawyer_sent_at = NULL WHERE id = ?")->execute([$caseId]);
    }
    notifyUser($db, groupLeaderUserId($db, $case['assigned_group'] ?? null), $caseId, 'return',
        "↩️ นิติกรเกษียนกลับเพื่อทบทวน: {$subjShort}", $note);
    audit('lawyer_return', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── นิติกรบันทึก/แก้ไขร่างรายงานผล (ยังไม่ส่ง — แก้ได้จนกว่าจะส่งให้ ผอ.กลุ่ม) ── */
if ($action === 'report') {
    $hasReportCol = in_array('report_note', $caseCols);
    if ($hasReportCol && !empty($case['report_sent_at'])) {
        err('ส่งรายงานให้ ผอ.กลุ่ม แล้ว ไม่สามารถแก้ไขได้', 409);
    }
    $note      = trim($body['note'] ?? '');
    $fileCount = (int)($body['file_count'] ?? 0);
    if ($note === '' && $fileCount < 1) err('กรุณาพิมพ์รายงานผลหรือแนบไฟล์อย่างน้อย 1 อย่าง', 422);
    if ($hasReportCol) {
        $db->prepare("UPDATE cases SET report_note = ? WHERE id = ?")->execute([$note ?: null, $caseId]);
    }
    $db->prepare("UPDATE cases SET status='reporting' WHERE id = ? AND status NOT IN ('closed','rejected')")->execute([$caseId]);
    // เริ่ม SLA ขั้น "ตรวจข้อเท็จจริง / ดำเนินการตามข้อสั่งการ" อัตโนมัติเมื่อเริ่มบันทึกรายงานผล
    try { startSlaStep($db, $caseId, slaKeyForCase($db, $caseId, 'investigate')); } catch (Throwable) {}
    audit('lawyer_report_draft', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── นิติกรส่งรายงานผลให้ ผอ.กลุ่ม (ล็อกการแก้ไข + แจ้งเตือน) ── */
if ($action === 'report_send') {
    $hasReportCol = in_array('report_note', $caseCols);
    if ($hasReportCol && !empty($case['report_sent_at'])) err('ส่งรายงานแล้ว', 409);
    $note = $hasReportCol ? trim($case['report_note'] ?? '') : '';
    $fc = $db->prepare("SELECT COUNT(*) FROM case_files WHERE case_id = ?");
    $fc->execute([$caseId]);
    $fileCount = (int)$fc->fetchColumn();
    if ($note === '' && $fileCount < 1) err('ยังไม่มีรายงานผลให้ส่ง กรุณาบันทึกรายงานก่อน', 422);
    $detail = $note !== '' ? $note : '(รายงานผลโดยแนบไฟล์)';
    if ($fileCount > 0) $detail .= "\n📎 มีไฟล์แนบในคลังสำนวน";
    addEvent($db, $caseId, 'รายงานผลการดำเนินการ', $actorName, $moment, $detail, 'checkCircle');
    if ($hasReportCol) $db->prepare("UPDATE cases SET report_sent_at = NOW() WHERE id = ?")->execute([$caseId]);
    notifyUser($db, groupLeaderUserId($db, $case['assigned_group'] ?? null), $caseId, 'report',
        "📄 นิติกรส่งรายงานผลการดำเนินการ: {$subjShort}", $detail);
    audit('lawyer_report_send', $caseId, $detail);
    json_out(['ok' => true]);
}

/* ── ผอ.กลุ่ม ส่งรายงานกลับให้นิติกรแก้ไข (นิติกรคนเดิม หรือเลือกนิติกรคนอื่นดำเนินการto ) ── */
if ($action === 'revise') {
    if (!in_array('report_sent_at', $caseCols) || !in_array('lawyer_id', $caseCols)) err('ระบบยังไม่รองรับการส่งกลับให้แก้ไข', 409);
    $leader = groupLeaderUserId($db, $case['assigned_group'] ?? null);
    if (!can_lead_case($db, $auth, $case)) err('เฉพาะผู้อำนวยการกลุ่มที่รับผิดชอบsubjectนี้', 403);
    if (empty($case['report_sent_at'])) err('ยังไม่มีรายงานที่ส่งมา หรือส่งกลับให้แก้ไขไปแล้ว', 409);
    if (in_array($case['status'], ['closed', 'rejected'], true)) err('subjectนี้สิ้นสุดแล้ว', 409);
    $done = $db->prepare("SELECT 1 FROM case_events WHERE case_id = ? AND title IN ('ผอ.กลุ่มส่งรายงานให้ธุรการ','ผอ.กลุ่มเสนอรายงานถึง ผอ.สำนัก','หัวหน้าธุรการเสนอรายงานถึง ผอ.สำนัก')
                          AND id > COALESCE((SELECT MAX(id) FROM case_events WHERE case_id = ? AND title IN ('รายงานผลการดำเนินการ','ผอ.สำนักส่งกลับให้ ผอ.กลุ่มแก้ไข')), 0) LIMIT 1");
    $done->execute([$caseId, $caseId]);
    if ($done->fetchColumn()) err('เสนอรายงานto  ผอ.สำนัก แล้ว ไม่สามารถส่งกลับให้แก้ไขได้', 409);

    $note = trim($body['note'] ?? '');
    if (mb_strlen($note) < 3) err('กรุณาระบุประเด็นที่ต้องแก้ไขอย่างน้อย 3 ตัวอักษร', 422);
    $oldLawyer = (string)($case['lawyer_id'] ?? '');
    $newLawyer = trim((string)($body['lawyer_id'] ?? '')) ?: $oldLawyer;
    if ($newLawyer === '') err('กรุณาเลือกนิติกรผู้ดำเนินการ', 422);
    $on = $db->prepare("SELECT name FROM officers WHERE id = ?");
    $on->execute([$newLawyer]);
    $newName = $on->fetchColumn();
    if (!$newName) err('ไม่พบนิติกรที่เลือก', 404);
    $changed = $newLawyer !== $oldLawyer;

    // ปลดล็อกรายงาน (ร่างเดิมยังอยู่ให้แก้to ) · ถ้าเปลี่ยนคน ส่งsubjectให้นิติกรคนใหม่ทันที (ล็อกการเปลี่ยนไว้เหมือนเดิม)
    $db->prepare("UPDATE cases SET report_sent_at = NULL, status = 'reporting'"
        . ($changed ? ', lawyer_id = ?' . (in_array('lawyer_sent_at', $caseCols) ? ', lawyer_sent_at = NOW()' : '') : '')
        . " WHERE id = ?")->execute($changed ? [$newLawyer, $caseId] : [$caseId]);

    // ไฟล์แนบประกอบการแก้ไข (อัปโหลดเข้าคลังสำนวนแล้ว — รับเฉพาะ id ของไฟล์ในsubjectนี้)
    $attNames = [];
    $fids = array_values(array_filter(array_map('intval', (array)($body['file_ids'] ?? []))));
    if ($fids) {
        $fq = $db->prepare("SELECT filename FROM case_files WHERE case_id = ? AND id IN (" . implode(',', array_fill(0, count($fids), '?')) . ") ORDER BY id");
        $fq->execute(array_merge([$caseId], $fids));
        $attNames = $fq->fetchAll(PDO::FETCH_COLUMN);
    }
    $attLine = $attNames ? chr(10) . '📎 ไฟล์แนบประกอบการแก้ไข: ' . implode(', ', $attNames) : '';
    $detail = $note . $attLine . "\n— ส่งถึง: {$newName}" . ($changed ? ' (เปลี่ยนผู้ดำเนินการ)' : '');
    addEvent($db, $caseId, 'ผอ.กลุ่มส่งกลับให้แก้ไขรายงาน', $actorName, $moment, $detail, 'flag');

    $lu = $db->prepare("SELECT id FROM users WHERE officer_id = ? AND active = 1 LIMIT 1");
    $lu->execute([$newLawyer]);
    notifyUser($db, $lu->fetchColumn() ?: null, $caseId, 'revise',
        ($changed ? "⚖️ ได้รับมอบหมายให้ดำเนินการto และแก้ไขรายงาน: " : "✏️ ผอ.กลุ่มส่งรายงานกลับให้แก้ไข: ") . $subjShort, $note . $attLine);
    if ($changed && $oldLawyer !== '') {
        $lu->execute([$oldLawyer]);
        notifyUser($db, $lu->fetchColumn() ?: null, $caseId, 'revise',
            "ℹ️ ผอ.กลุ่มมอบหมายให้ {$newName} ดำเนินการto : {$subjShort}", $note);
    }
    audit('report_revise', $caseId, ($changed ? "lawyer {$oldLawyer}->{$newLawyer} " : '') . $note);
    json_out(['ok' => true, 'lawyer_changed' => $changed]);
}

/* ── ไฟล์แนบประกอบข้อสั่งการ (อัปโหลดเข้าคลังสำนวนแล้ว — รับ id ของไฟล์ในsubjectนี้) → บรรทัดสรุปชื่อไฟล์ ── */
function attachedFilesLine(PDO $db, string $caseId, $ids, string $label): string {
    $fids = array_values(array_filter(array_map('intval', (array)$ids)));
    if (!$fids) return '';
    $fq = $db->prepare("SELECT filename FROM case_files WHERE case_id = ? AND id IN (" . implode(',', array_fill(0, count($fids), '?')) . ") ORDER BY id");
    $fq->execute(array_merge([$caseId], $fids));
    $names = $fq->fetchAll(PDO::FETCH_COLUMN);
    return $names ? chr(10) . '📎 ' . $label . ': ' . implode(', ', $names) : '';
}

/**
 * ส่งรายงานกลับให้นิติกรแก้ไขโดยตรง (ไม่ผ่านผู้บังคับบัญชาตามลำดับ) — ใช้ได้ทุกระดับ
 * เปิดขั้นตรวจข้อเท็จจริงใหม่ · ล้างขั้นเสนอผู้บังคับบัญชา/ออกคำสั่ง · ปลดล็อกรายงาน (ร่างเดิมยังอยู่)
 * นิติกรแก้แล้วส่งรายงานใหม่ → เสนอตามขั้นตอนเดิม (ผอ.กลุ่ม → (ธุรการ) → ผอ.สำนัก)
 */
function sendBackToLawyer(PDO $db, array $case, string $newLawyer, string $note, string $att, string $title,
                          string $actorName, string $moment, string $notifTitle): array {
    $caseId   = $case['id'];
    $caseCols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
    $oldLawyer = (string)($case['lawyer_id'] ?? '');
    $on = $db->prepare("SELECT name FROM officers WHERE id = ?");
    $on->execute([$newLawyer]);
    $newName = $on->fetchColumn();
    if (!$newName) err('ไม่พบนิติกรที่เลือก', 404);
    $changed = $newLawyer !== $oldLawyer;

    $kInv   = slaKeyForCase($db, $caseId, 'investigate');
    $kBoss  = slaKeyForCase($db, $caseId, 'propose_boss');
    $kOrder = slaKeyForCase($db, $caseId, 'order');
    $db->prepare("UPDATE case_events SET ev_status='active', completed_at=NULL, started_at=COALESCE(started_at,NOW()) WHERE case_id = ? AND step_key = ?")
       ->execute([$caseId, $kInv]);
    $db->prepare("UPDATE case_events SET ev_status='pending', started_at=NULL, completed_at=NULL WHERE case_id = ? AND step_key IN (?, ?)")
       ->execute([$caseId, $kBoss, $kOrder]);

    $set = ["status = 'reporting'"]; $par = [];
    if (in_array('report_sent_at', $caseCols, true)) $set[] = 'report_sent_at = NULL';
    foreach (['ext_sent_at', 'ext_dispatched_at'] as $c) if (in_array($c, $caseCols, true)) $set[] = "$c = NULL";
    if ($changed) {
        $set[] = 'lawyer_id = ?'; $par[] = $newLawyer;
        if (in_array('lawyer_sent_at', $caseCols, true)) $set[] = 'lawyer_sent_at = NOW()';
    }
    $par[] = $caseId;
    $db->prepare('UPDATE cases SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($par);

    $detail = $note . $att . "\n— ส่งถึง: {$newName}" . ($changed ? ' (เปลี่ยนผู้ดำเนินการ)' : '');
    addEvent($db, $caseId, $title, $actorName, $moment, $detail, 'flag');

    $subj = mb_substr($case['subject'] ?? $caseId, 0, 50);
    notify_officer($db, $newLawyer, $caseId, 'revise', ($changed ? "⚖️ ได้รับมอบหมายให้แก้ไขรายงาน: " : $notifTitle) . $subj, $note . $att);
    if ($changed && $oldLawyer !== '') {
        notify_officer($db, $oldLawyer, $caseId, 'revise', "ℹ️ มอบหมายให้ {$newName} แก้ไขรายงานแทน: {$subj}", $note);
    }
    // แจ้ง ผอ.กลุ่มทราบ (รายงานฉบับแก้ไขจะเสนอผ่าน ผอ.กลุ่มอีกครั้ง)
    notify_user($db, groupLeaderUserId($db, $case['assigned_group'] ?? null), $caseId, 'revise',
        "ℹ️ {$title}: {$subj}", "ส่งถึง {$newName} โดยตรง — รายงานฉบับแก้ไขจะเสนอผ่านท่านตามขั้นตอน" . "\n" . $note);
    return ['lawyer_changed' => $changed, 'lawyer_name' => $newName];
}

/* ── ผอ.สำนัก พิจารณารายงานผล ──
      boss_external → ส่งรายงานให้หน่วยงานภายนอก: ส่งto หัวหน้าธุรการนำเอกสารออก รอเลขาธิการ กอศ. (หรือผู้แทน) ลงนาม
      boss_return   → ส่งกลับให้นิติกรผู้ดำเนินการแก้ไขโดยตรง (ไม่ผ่าน ผอ.กลุ่ม) — รายงานฉบับแก้ไขเสนอตามขั้นตอนเดิม */
if ($action === 'boss_external' || $action === 'boss_return') {
    if (!in_array($auth['role'], ['dir_admin', 'admin'], true)) err('เฉพาะผู้อำนวยการสำนัก', 403);
    if (in_array($case['status'], ['closed', 'rejected'], true)) err('subjectนี้สิ้นสุดแล้ว', 409);
    $note = trim($body['note'] ?? '');
    if (mb_strlen($note) < 3) err('กรุณาระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร', 422);
    $att = attachedFilesLine($db, $caseId, $body['file_ids'] ?? [], 'ไฟล์แนบประกอบข้อสั่งการ');

    if ($action === 'boss_return') {
        $lawyer = (string)($case['lawyer_id'] ?? '');
        if ($lawyer === '') err('subjectนี้ยังไม่มีนิติกรผู้ดำเนินการ', 409);
        $r = sendBackToLawyer($db, $case, $lawyer, $note, $att, 'ผอ.สำนักส่งกลับให้นิติกรแก้ไข', $actorName, $moment,
            "↩️ ผอ.สำนักส่งรายงานกลับให้แก้ไข: ");
        audit('boss_return', $caseId, $note);
        json_out(['ok' => true] + $r);
    }

    if (!in_array('ext_sent_at', $caseCols, true)) err('ระบบยังไม่รองรับ (รอ migrate)', 409);
    $agency = trim((string)($body['agency'] ?? ''));
    if ($agency === '') err('กรุณาเลือกหน่วยงานที่จะส่งรายงาน', 422);
    if (mb_strlen($agency) > 400) $agency = mb_substr($agency, 0, 400);
    completeSlaStep($db, $caseId, slaKeyForCase($db, $caseId, 'propose_boss'));
    startSlaStep($db, $caseId, slaKeyForCase($db, $caseId, 'order'));
    $db->prepare("UPDATE cases SET ext_agency = ?, ext_sent_at = NOW(), ext_dispatched_at = NULL,
                  sign_name = NULL, sign_position = NULL, sign_date = NULL WHERE id = ?")->execute([$agency, $caseId]);
    addEvent($db, $caseId, 'ผอ.สำนักสั่งส่งรายงานให้หน่วยงานภายนอก', $actorName, $moment,
        "ส่งถึง: {$agency}\n{$note}{$att}", 'send');
    foreach (hs_user_ids($db) as $hsId) {
        notify_user($db, $hsId, $caseId, 'ext_send', "📤 ส่งรายงานให้หน่วยงานภายนอก: {$subjShort}",
            "ผอ.สำนักสั่งส่งรายงานถึง {$agency} — โปรดนำเอกสารส่งออกเพื่อรอเลขาธิการ กอศ. ลงนาม\nข้อสั่งการ: {$note}{$att}");
    }
    $info = "ผอ.สำนักสั่งส่งรายงานถึง {$agency} — รอเลขาธิการ กอศ. ลงนาม";
    notify_user($db, groupLeaderUserId($db, $case['assigned_group'] ?? null), $caseId, 'ext_send', "📤 {$subjShort}", $info);
    if (!empty($case['lawyer_id'])) notify_officer($db, $case['lawyer_id'], $caseId, 'ext_send', "📤 {$subjShort}", $info);
    audit('boss_external', $caseId, "{$agency} — {$note}");
    json_out(['ok' => true]);
}

/* ── หัวหน้าธุรการ: subjectที่ ผอ.สำนักสั่งส่งหน่วยงานภายนอก ──
      hs_dispatch → นำเอกสารส่งออกจากสำนักแล้ว (รอลงนาม)
      hs_signed   → บันทึกการลงนาม { sign_name, sign_position, sign_date } → เสร็จสิ้น
      hs_returned → ถูกตีกลับให้แก้ไข → ส่งนิติกร (ค่าเริ่มต้นคนเดิม) แก้ไขโดยตรง { note, lawyer_id?, file_ids? } */
if (in_array($action, ['hs_dispatch', 'hs_signed', 'hs_returned'], true)) {
    if (!in_array($auth['role'], ['head_secretary', 'admin'], true)) err('เฉพาะหัวหน้าธุรการ', 403);
    if (empty($case['ext_sent_at'])) err('subjectนี้ยังไม่ได้รับคำสั่งให้ส่งหน่วยงานภายนอก', 409);
    if (in_array($case['status'], ['closed', 'rejected'], true)) err('subjectนี้สิ้นสุดแล้ว', 409);
    $note = trim($body['note'] ?? '');

    if ($action === 'hs_dispatch') {
        $db->prepare("UPDATE cases SET ext_dispatched_at = NOW() WHERE id = ?")->execute([$caseId]);
        addEvent($db, $caseId, 'หัวหน้าธุรการส่งเอกสารออกจากสำนัก', $actorName, $moment,
            'ส่งถึง: ' . ($case['ext_agency'] ?? '-') . ' — รอเลขาธิการ กอศ. หรือผู้ทำหน้าที่แทนลงนาม' . ($note !== '' ? "\n{$note}" : ''), 'send');
        audit('hs_dispatch', $caseId, $note);
        json_out(['ok' => true]);
    }

    if ($action === 'hs_signed') {
        $sn = trim((string)($body['sign_name'] ?? ''));
        $sp = trim((string)($body['sign_position'] ?? ''));
        $sd = trim((string)($body['sign_date'] ?? ''));
        if (mb_strlen($sn) < 2) err('กรุณาระบุชื่อผู้ลงนาม', 422);
        if (mb_strlen($sp) < 2) err('กรุณาระบุตำแหน่งผู้ลงนาม', 422);
        $dt = DateTime::createFromFormat('Y-m-d', $sd);
        if (!$dt || $dt->format('Y-m-d') !== $sd) err('กรุณาระบุวันที่ลงนาม', 422);
        if ($sd > date('Y-m-d')) err('วันที่ลงนามต้องไม่เป็นวันในอนาคต', 422);
        $att = attachedFilesLine($db, $caseId, $body['file_ids'] ?? [], 'ไฟล์แนบ');
        $thM = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
        $sdTh = (int)$dt->format('j') . ' ' . $thM[(int)$dt->format('n')] . ' ' . ((int)$dt->format('Y') + 543);
        $signTxt = "ลงนามโดย {$sn} ตำแหน่ง {$sp} เมื่อวันที่ {$sdTh}";

        $db->prepare("UPDATE cases SET sign_name = ?, sign_position = ?, sign_date = ?, status = 'closed', progress = 100,
                      ext_dispatched_at = COALESCE(ext_dispatched_at, NOW()) WHERE id = ?")->execute([$sn, $sp, $sd, $caseId]);
        $kOrder = slaKeyForCase($db, $caseId, 'order');
        startSlaStep($db, $caseId, $kOrder);
        $db->prepare("UPDATE case_events SET ev_status='done', completed_at=NOW(), started_at=COALESCE(started_at,NOW()),
                      detail=?, actor=?, moment=? WHERE case_id=? AND step_key=?")
           ->execute(["{$signTxt}\nส่งถึง: " . ($case['ext_agency'] ?? '-') . ($note !== '' ? "\n{$note}" : '') . $att, $actorName, $moment, $caseId, $kOrder]);
        addEvent($db, $caseId, 'บันทึกการลงนาม — เสร็จสิ้น', $actorName, $moment, $signTxt . ($note !== '' ? "\n{$note}" : '') . $att, 'checkCircle');
        // subjectเสร็จสิ้นสมบูรณ์ (ไม่ต้องเก็บsubjectซ้ำ)
        addEvent($db, $caseId, 'เก็บsubjectเสร็จสิ้น', $actorName, $moment, 'เสร็จสิ้น — ' . $signTxt, 'checkCircle');
        $info = "สำนวน {$caseId} {$signTxt} — เสร็จสิ้นการดำเนินการ";
        notify_role($db, 'dir_admin', $caseId, 'order_done', "✅ ลงนามแล้ว — เสร็จสิ้น: {$subjShort}", $info);
        notify_user($db, groupLeaderUserId($db, $case['assigned_group'] ?? null), $caseId, 'order_done', "✅ ลงนามแล้ว — เสร็จสิ้น: {$subjShort}", $info);
        if (!empty($case['lawyer_id'])) notify_officer($db, $case['lawyer_id'], $caseId, 'order_done', "✅ ลงนามแล้ว — เสร็จสิ้น: {$subjShort}", $info);
        audit('case_closed', $caseId, $signTxt);
        json_out(['ok' => true]);
    }

    // hs_returned
    if (mb_strlen($note) < 3) err('กรุณาระบุประเด็นที่ต้องแก้ไขอย่างน้อย 3 ตัวอักษร', 422);
    $lawyer = trim((string)($body['lawyer_id'] ?? '')) ?: (string)($case['lawyer_id'] ?? '');
    if ($lawyer === '') err('กรุณาเลือกนิติกรผู้ดำเนินการแก้ไข', 422);
    $att = attachedFilesLine($db, $caseId, $body['file_ids'] ?? [], 'ไฟล์แนบประกอบการแก้ไข');
    $r = sendBackToLawyer($db, $case, $lawyer, $note, $att, 'ถูกตีกลับให้แก้ไข — ส่งนิติกรแก้ไข', $actorName, $moment,
        "↩️ subjectถูกตีกลับให้แก้ไข: ");
    notify_role($db, 'dir_admin', $caseId, 'revise', "↩️ subjectถูกตีกลับให้แก้ไข: {$subjShort}",
        "หัวหน้าธุรการส่งให้ {$r['lawyer_name']} แก้ไข\n{$note}");
    audit('hs_returned', $caseId, $note);
    json_out(['ok' => true] + $r);
}

/* ── ผอ.กลุ่มร่วมดำเนินการ: แยกเป็นsubjectย่อยของกลุ่มตน (subjectที่มอบกลุ่มร่วมไว้ก่อนมีระบบsubjectย่อย) ── */
if ($action === 'co_split') {
    require_once __DIR__ . '/_group_receipt_lib.php';
    if (!in_array('parent_case_id', $caseCols, true)) err('ระบบยังไม่รองรับsubjectย่อย (รอ migrate)', 409);
    if (!empty($case['parent_case_id'])) err('subjectนี้เป็นsubjectย่อยอยู่แล้ว', 409);
    $co = cgtsCoGroups($case['co_groups'] ?? null);
    $want = trim((string)($body['group'] ?? ''));
    $mine = leader_group_names($db, (int)$auth['id']);
    $targets = $want !== '' ? [$want] : array_values(array_intersect($co, $mine));
    if (!$targets) err('ท่านไม่ได้เป็น ผอ.กลุ่มร่วมดำเนินการของsubjectนี้', 403);
    $made = [];
    foreach ($targets as $g) {
        if (!in_array($g, $co, true)) err('กลุ่ม "' . $g . '" ไม่ได้เป็นกลุ่มร่วมดำเนินการของsubjectนี้', 422);
        if ($auth['role'] !== 'admin' && !in_array($g, $mine, true)) err('เฉพาะ ผอ.กลุ่ม "' . $g . '"', 403);
        $kid = spawnCoGroupCase($db, $caseId, $g, trim($body['note'] ?? '') ?: null, (int)$auth['id'], $actorName);
        if ($kid) $made[] = $kid;
    }
    $ks = $db->prepare("SELECT id FROM cases WHERE parent_case_id = ? AND assigned_group IN (" . implode(',', array_fill(0, count($targets), '?')) . ") ORDER BY id");
    $ks->execute(array_merge([$caseId], $targets));
    $ids = $ks->fetchAll(PDO::FETCH_COLUMN);
    audit('co_split', $caseId, 'groups=' . implode(',', $targets) . ' new=' . implode(',', $made));
    json_out(['ok' => true, 'created' => $made, 'ids' => $ids]);
}

/* ── ผอ.กลุ่ม ส่งรายงานผลกลับให้ธุรการ (เสร็จสิ้นขั้นตรวจข้อเท็จจริง) ── */
if ($action === 'forward_up') {
    if (is_dir_legal($auth['role']) && !can_lead_case($db, $auth, $case)) err('เฉพาะผู้อำนวยการกลุ่มที่รับผิดชอบsubjectนี้ (กลุ่มร่วมดำเนินการ ให้รายงานจากsubjectย่อยของกลุ่มตน)', 403);
    $note = trim($body['note'] ?? '');
    // ต้องมีความเห็น/ข้อสั่งการ นอกเหนือจากบรรทัดคำขึ้นต้น "เรียน ..."
    $lines = explode(chr(10), str_replace(chr(13), '', $note));
    if ($lines && mb_strpos(trim($lines[0]), 'เรียน') === 0) array_shift($lines);
    $body0 = trim(implode(' ', $lines));
    if (mb_strlen($body0) < 3) err('กรุณาระบุความเห็น/ข้อสั่งการอย่างน้อย 3 ตัวอักษร (นอกเหนือจากคำขึ้นต้น)', 422);
    $track = caseWorkTrack($db, $case['assigned_group'] ?? null);
    if ($track === 'general') {
        // สายบริหารทั่วไป: หัวหน้าธุรการเสนอรายงานตรงถึง ผอ.สำนัก (ไม่ผ่านธุรการอีกชั้น)
        addEvent($db, $caseId, 'หัวหน้าธุรการเสนอรายงานถึง ผอ.สำนัก', $actorName, $moment, $note, 'flag');
        try { completeSlaStep($db, $caseId, 'ga_execute'); } catch (Throwable) {}
        try { startSlaStep($db, $caseId, 'ga_propose_boss'); } catch (Throwable) {}
        foreach ($db->query("SELECT id FROM users WHERE role='dir_admin' AND active=1")->fetchAll(PDO::FETCH_COLUMN) as $daId) {
            notifyUser($db, $daId, $caseId, 'clerk_forward', "📤 หัวหน้าธุรการเสนอรายงานผลถึงท่าน: {$subjShort}", $note);
        }
        audit('forward_report_up', $caseId, "[general] {$note}");
        json_out(['ok' => true]);
    }
    // ผู้รับผิดชอบsubject (clerk) — subjectที่ ผอ.สำนักส่งตรงถึง ผอ.กลุ่ม: clerk = ผอ.กลุ่มเอง หรือไม่มี clerk
    $clerkUid = null;
    if (!empty($case['assignee_id'])) {
        $cu = $db->prepare("SELECT id FROM users WHERE officer_id = ? AND active = 1 LIMIT 1");
        $cu->execute([$case['assignee_id']]);
        $clerkUid = $cu->fetchColumn() ?: null;
    }
    // subjectย่อยของกลุ่มร่วมดำเนินการ → รายงานตรงถึง ผอ.สำนักเสมอ
    if (!$clerkUid || (int)$clerkUid === (int)$auth['id'] || !empty($case['parent_case_id'])) {
        // ไม่ต้องผ่านธุรการ → เสนอรายงานถึง ผอ.สำนัก โดยตรง (เริ่มขั้นเสนอผู้บังคับบัญชา)
        addEvent($db, $caseId, 'ผอ.กลุ่มเสนอรายงานถึง ผอ.สำนัก', $actorName, $moment, $note, 'flag');
        try { completeSlaStep($db, $caseId, 'investigate'); } catch (Throwable) {}
        try { startSlaStep($db, $caseId, 'propose_boss'); } catch (Throwable) {}
        foreach ($db->query("SELECT id FROM users WHERE role='dir_admin' AND active=1")->fetchAll(PDO::FETCH_COLUMN) as $daId) {
            notifyUser($db, $daId, $caseId, 'clerk_forward', "📤 ผอ.กลุ่มเสนอรายงานผลถึงท่าน: {$subjShort}", $note);
        }
        if (!empty($case['parent_case_id'])) {
            addEvent($db, $case['parent_case_id'], 'กลุ่มร่วมดำเนินการรายงานผลถึง ผอ.สำนัก', $actorName, $moment,
                ($case['assigned_group'] ?? '') . ' — subject ' . $caseId . chr(10) . $note, 'users');
        }
        audit('forward_report_up', $caseId, "[direct] {$note}");
        json_out(['ok' => true, 'direct' => true]);
    }
    addEvent($db, $caseId, 'ผอ.กลุ่มส่งรายงานให้ธุรการ', $actorName, $moment, $note, 'flag');
    // เสร็จสิ้น SLA ขั้น "ตรวจข้อเท็จจริง"
    try { completeSlaStep($db, $caseId, 'investigate'); } catch (Throwable) {}
    // แจ้งธุรการเจ้าของsubject (clerk = user ที่ผูกกับ assignee_id)
    if (!empty($case['assignee_id'])) {
        $cu = $db->prepare("SELECT id FROM users WHERE officer_id = ? AND active = 1 LIMIT 1");
        $cu->execute([$case['assignee_id']]);
        notifyUser($db, $cu->fetchColumn() ?: null, $caseId, 'forward_up',
            "📤 ผอ.กลุ่มส่งรายงานผลกลับให้ท่าน โปรดเกษียนto  ผอ.สำนัก: {$subjShort}", $note);
    }
    audit('forward_report_up', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── ธุรการเกษียนรายงานผลto  ผอ.สำนัก (เริ่มขั้นเสนอผู้บังคับบัญชา) ── */
if ($action === 'clerk_forward') {
    $note = trim($body['note'] ?? '');
    if (mb_strlen($note) < 3) err('กรุณาระบุข้อความอย่างน้อย 3 ตัวอักษร', 422);
    addEvent($db, $caseId, 'ธุรการเกษียนรายงานถึง ผอ.สำนัก', $actorName, $moment, $note, 'flag');
    // เริ่ม SLA ขั้น "เสนอผู้บังคับบัญชา"
    try { startSlaStep($db, $caseId, 'propose_boss'); } catch (Throwable) {}
    foreach ($db->query("SELECT id FROM users WHERE role='dir_admin' AND active=1")->fetchAll(PDO::FETCH_COLUMN) as $daId) {
        notifyUser($db, $daId, $caseId, 'clerk_forward', "📤 ธุรการเกษียนรายงานผลถึงท่าน: {$subjShort}", $note);
    }
    audit('clerk_forward_up', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── สายบริหารทั่วไป: เจ้าหน้าที่ธุรการบันทึก/แก้ไขร่างรายงานการดำเนินงาน (แก้ได้จนกว่าจะส่ง) ── */
if ($action === 'clerk_report') {
    $hasReportCol = in_array('report_note', $caseCols);
    if ($hasReportCol && !empty($case['report_sent_at'])) err('ส่งรายงานให้ ผอ.สำนัก แล้ว ไม่สามารถแก้ไขได้', 409);
    $note      = trim($body['note'] ?? '');
    $fileCount = (int)($body['file_count'] ?? 0);
    if ($note === '' && $fileCount < 1) err('กรุณาพิมพ์รายงานหรือแนบไฟล์อย่างน้อย 1 อย่าง', 422);
    if ($hasReportCol) $db->prepare("UPDATE cases SET report_note = ? WHERE id = ?")->execute([$note ?: null, $caseId]);
    $db->prepare("UPDATE cases SET status='reporting' WHERE id = ? AND status NOT IN ('closed','rejected')")->execute([$caseId]);
    // เริ่มขั้น "ดำเนินการตามข้อสั่งการ" อัตโนมัติเมื่อเริ่มบันทึกรายงาน
    try { startSlaStep($db, $caseId, 'ga_execute'); } catch (Throwable) {}
    audit('clerk_report_draft', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── สายบริหารทั่วไป: เจ้าหน้าที่ธุรการส่งรายงานการดำเนินงานให้ ผอ.สำนัก (ล็อก + แจ้งเตือน) ── */
if ($action === 'clerk_report_send') {
    $hasReportCol = in_array('report_note', $caseCols);
    if ($hasReportCol && !empty($case['report_sent_at'])) err('ส่งรายงานแล้ว', 409);
    $note = $hasReportCol ? trim($case['report_note'] ?? '') : '';
    $fc = $db->prepare("SELECT COUNT(*) FROM case_files WHERE case_id = ?");
    $fc->execute([$caseId]);
    $fileCount = (int)$fc->fetchColumn();
    if ($note === '' && $fileCount < 1) err('ยังไม่มีรายงานให้ส่ง กรุณาบันทึกรายงานก่อน', 422);
    $detail = $note !== '' ? $note : '(รายงานการดำเนินงานโดยแนบไฟล์)';
    if ($fileCount > 0) $detail .= "\n📎 แนบไฟล์ในคลังสำนวน {$fileCount} ไฟล์";
    addEvent($db, $caseId, 'รายงานการดำเนินงาน', $actorName, $moment, $detail, 'checkCircle');
    if ($hasReportCol) $db->prepare("UPDATE cases SET report_sent_at = NOW() WHERE id = ?")->execute([$caseId]);
    // เสร็จสิ้นขั้นดำเนินการ แล้วเริ่มขั้นเสนอผู้บังคับบัญชา (ให้ ผอ.สำนัก พิจารณาสั่งการ)
    try { completeSlaStep($db, $caseId, 'ga_assign'); } catch (Throwable) {}
    try { completeSlaStep($db, $caseId, 'ga_execute'); } catch (Throwable) {}
    try { startSlaStep($db, $caseId, 'ga_propose_boss'); } catch (Throwable) {}
    foreach ($db->query("SELECT id FROM users WHERE role='dir_admin' AND active=1")->fetchAll(PDO::FETCH_COLUMN) as $daId) {
        notifyUser($db, $daId, $caseId, 'clerk_report', "📄 เจ้าหน้าที่รายงานการดำเนินงาน: {$subjShort}", $detail);
    }
    audit('clerk_report_send', $caseId, $detail);
    json_out(['ok' => true]);
}

/* ── หัวหน้าธุรการ: เก็บsubject — เสร็จสิ้นการดำเนินงาน ── */
if ($action === 'hs_archive') {
    $note = trim($body['note'] ?? '') ?: 'เก็บsubject เสร็จสิ้นการดำเนินงาน';
    addEvent($db, $caseId, 'เก็บsubjectเสร็จสิ้น', $actorName, $moment, $note, 'checkCircle');
    audit('hs_archive', $caseId, $note);
    json_out(['ok' => true]);
}

/* ── หัวหน้าธุรการ: ดำเนินการเป็นsubjectใหม่ —
      subjectเดิมถูกจัดเก็บ + สำเนาsubject/ไฟล์ทั้งหมดออกเป็นเลขรับใหม่ (status=received) ── */
if ($action === 'hs_reopen') {
    $note = trim($body['note'] ?? '') ?: 'นำกลับมาดำเนินการเป็นsubjectใหม่';

    // ออกเลขsubjectใหม่ (ตรรกะเดียวกับ nextCaseId ใน cases.php)
    $year = date('Y') + 543;
    try { $pfx = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_prefix'")->fetchColumn(); }
    catch (Throwable) { $pfx = null; }
    $pfx    = preg_replace('/[^A-Za-z0-9ก-๙]/', '', $pfx ?: 'CMP');
    $prefix = "{$pfx}-{$year}-";
    $last   = $db->prepare("SELECT id FROM cases WHERE id LIKE ? AND LENGTH(id) = ? ORDER BY id DESC LIMIT 1");
    $last->execute([$prefix . '%', strlen($prefix) + 4]);   // ไม่นับsubjectย่อย (<เลข>-2)
    $lastId = $last->fetchColumn();
    $newId  = $prefix . str_pad($lastId ? ((int)substr($lastId, strlen($prefix), 4) + 1) : 1, 4, '0', STR_PAD_LEFT);
    if (is_test_case_id($caseId)) $newId = next_test_case_id($db);   // subjectทดสอบ → เลขทดสอบ (ไม่กินเลขจริง)

    // track_token ใหม่ (ถ้าคอลัมน์มี)
    $newToken = null;
    if (array_key_exists('track_token', $case)) {
        do {
            $newToken = strtoupper(bin2hex(random_bytes(5)));
            $ex = $db->prepare("SELECT id FROM cases WHERE track_token=?");
            $ex->execute([$newToken]);
        } while ($ex->fetchColumn());
    }

    // สำเนาข้อมูลsubject (เริ่มกระบวนการใหม่ — ไม่คัดลอกผู้รับผิดชอบ/ข้อสั่งการ/รายงานเดิม)
    $copyCols = array_values(array_intersect(
        ['subject','track','cat','channel','cls','priority','anon','complainant','contact','agency','detail','sla'],
        $caseCols
    ));
    $insCols = array_merge(['id'], $copyCols, ['status','progress','received_date','created_by']);
    $insVals = [$newId];
    foreach ($copyCols as $cc) $insVals[] = $case[$cc];
    $insVals = array_merge($insVals, ['received', 0, date('Y-m-d'), (int)$auth['id']]);
    if ($newToken !== null) { $insCols[] = 'track_token'; $insVals[] = $newToken; }
    // subjectสืบเนื่อง — อ้างเลขsubjectเดิม (ถ้ามีคอลัมน์)
    if (in_array('origin_case_id', $caseCols)) { $insCols[] = 'origin_case_id'; $insVals[] = $caseId; }
    $db->prepare("INSERT INTO cases (" . implode(',', $insCols) . ") VALUES (" .
        implode(',', array_fill(0, count($insVals), '?')) . ")")->execute($insVals);

    // สำเนาไฟล์ทั้งหมด (คัดลอกไฟล์จริงบนดิสก์ด้วย)
    $uploadDir = __DIR__ . '/../uploads/';
    $fq = $db->prepare("SELECT filename, stored_name, size_label, cls FROM case_files WHERE case_id = ?");
    $fq->execute([$caseId]);
    $nFiles = 0;
    foreach ($fq->fetchAll() as $f) {
        $newStored = $f['stored_name'];
        if ($f['stored_name'] && is_file($uploadDir . $f['stored_name'])) {
            $ext = pathinfo($f['stored_name'], PATHINFO_EXTENSION);
            $newStored = bin2hex(random_bytes(16)) . ($ext ? '.' . $ext : '');
            if (!copy($uploadDir . $f['stored_name'], $uploadDir . $newStored)) $newStored = $f['stored_name'];
        }
        $db->prepare("INSERT INTO case_files (case_id, filename, stored_name, size_label, cls) VALUES (?,?,?,?,?)")
           ->execute([$newId, $f['filename'], $newStored, $f['size_label'], $f['cls']]);
        $nFiles++;
    }

    // เริ่มขั้น "รับsubject" ของsubjectใหม่ + บันทึกที่มา
    try { startSlaStep($db, $newId, 'receive'); } catch (Throwable) {}
    addEvent($db, $newId, 'รับsubjectเข้าระบบ (subjectใหม่จาก ' . $caseId . ')', $actorName, $moment,
        $note . ($nFiles ? "\n📎 สำเนาไฟล์ {$nFiles} ไฟล์จากsubjectเดิม" : ''), 'inbox');

    // subjectเดิม: บันทึกการจัดเก็บ (คงสถานะ closed)
    addEvent($db, $caseId, 'ดำเนินการเป็นsubjectใหม่', $actorName, $moment,
        $note . "\nออกเลขsubjectใหม่: {$newId}", 'flag');

    audit('hs_reopen', $caseId, "new={$newId} files={$nFiles}");
    json_out(['ok' => true, 'new_id' => $newId]);
}

/* ── หัวหน้าธุรการ: จัดทำหนังสือส่ง (เลขาธิการ Vocational Education Commission / หน่วยงานภายนอก) ── */
if ($action === 'hs_send_letter') {
    $recipient = trim($body['recipient'] ?? '');
    $note      = trim($body['note'] ?? '');
    if ($recipient === '') err('กรุณาระบุปลายทางหนังสือส่ง', 422);
    if (mb_strlen($note) < 10) err('กรุณาระบุรายละเอียดอย่างน้อย 10 ตัวอักษร', 422);
    $fileCount = (int)($body['file_count'] ?? 0);

    addEvent($db, $caseId, 'จัดทำหนังสือส่ง', $actorName, $moment,
        "ถึง: {$recipient}\n{$note}" . ($fileCount > 0 ? "\n📎 แนบไฟล์หลักฐาน {$fileCount} ไฟล์ (ดูในคลังสำนวน)" : ''), 'send');

    // ปลายทางเป็นผู้บริหารระดับสูงในระบบ → แจ้งเตือน; ไม่ใช่ → บันทึกเป็นหน่วยงานภายนอกไว้ใช้ครั้งto ไป
    $eu = $db->prepare("SELECT id FROM users WHERE display_name = ? AND role IN ('secretary','deputy_secretary') AND active=1 LIMIT 1");
    $eu->execute([$recipient]);
    $execId = $eu->fetchColumn();
    if ($execId) {
        notifyUser($db, (int)$execId, $caseId, 'send_letter',
            "📨 หนังสือส่งถึงท่าน: {$subjShort}", $note);
    } else {
        try {
            $ex = $db->prepare("SELECT id FROM lookup_items WHERE category='external_agency' AND name=? LIMIT 1");
            $ex->execute([$recipient]);
            if (!$ex->fetchColumn()) {
                $db->prepare("INSERT INTO lookup_items (category, name, sort_order, active) VALUES ('external_agency', ?, 999, 1)")
                   ->execute([$recipient]);
            }
        } catch (Throwable) {}
    }

    audit('hs_send_letter', $caseId, "to={$recipient}");
    json_out(['ok' => true]);
}

err('action ไม่ถูกต้อง', 400);
