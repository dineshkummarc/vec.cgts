<?php
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_group_receipt_lib.php';

$auth   = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

/* ====== GET /api/proposals.php — รายการข้อเสนอรอการอนุมัติ (dir_legal / admin) ====== */
if ($method === 'GET') {
    if (!in_array($auth['role'], ['admin','dir_legal','dir_legal2','dir_legal3','dir_admin'], true)) err('Forbidden', 403);

    $caseId = trim($_GET['case_id'] ?? '');
    // lawyer_id อาจยังไม่ได้ migrate
    $caseCols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
    $lawyerSel = in_array('lawyer_id', $caseCols) ? 'c.lawyer_id AS case_lawyer' : 'NULL AS case_lawyer';
    $sql = "
        SELECT p.id, p.case_id, p.from_task_no, p.to_task_no,
               p.proposed_officer, p.proposed_groups, p.proposed_personnel, p.proposed_by,
               p.propose_note, p.status, p.final_officer,
               p.reviewed_by, p.review_note, p.created_at, p.reviewed_at,
               u.display_name AS proposed_by_name,
               o.name AS proposed_officer_name,
               c.subject AS case_subject,
               c.assignee_id AS case_assignee,
               $lawyerSel
        FROM case_task_proposals p
        LEFT JOIN users    u ON u.id = p.proposed_by
        LEFT JOIN officers o ON o.id = p.proposed_officer
        LEFT JOIN cases    c ON c.id = p.case_id
        WHERE p.from_task_no = 0 AND p.status = 'pending'
    ";
    $params = [];
    if ($caseId !== '') {
        $sql .= ' AND p.case_id = ?';
        $params[] = $caseId;
    }
    $sql .= ' ORDER BY p.created_at DESC';

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    json_out($stmt->fetchAll());
}

/* ====== POST /api/proposals.php — หัวหน้าธุรการนำเสนอ ====== */
if ($method === 'POST') {
    if ($auth['role'] !== 'head_secretary' && $auth['role'] !== 'admin') err('Forbidden', 403);

    $b               = json_decode(file_get_contents('php://input'), true) ?? [];
    $caseId          = trim($b['case_id'] ?? '');
    $proposedOfficer = trim($b['proposed_officer'] ?? '') ?: null;
    $note            = trim($b['note'] ?? '') ?: null;
    // proposed_groups: array of group name strings
    $proposedGroups     = (isset($b['proposed_groups']) && is_array($b['proposed_groups']) && count($b['proposed_groups']))
                          ? json_encode($b['proposed_groups'], JSON_UNESCAPED_UNICODE) : null;
    // proposed_personnel: array of officer id strings
    $proposedPersonnel  = (isset($b['proposed_personnel']) && is_array($b['proposed_personnel']) && count($b['proposed_personnel']))
                          ? json_encode($b['proposed_personnel'], JSON_UNESCAPED_UNICODE) : null;

    if (!$caseId) err('ต้องระบุ case_id');

    // ตรวจว่าสำนวนยังไม่ได้รับมอบหมาย
    $row = $db->prepare('SELECT id, assignee_id FROM cases WHERE id=?');
    $row->execute([$caseId]);
    $case = $row->fetch();
    if (!$case) err('ไม่พบสำนวน', 404);
    if ($case['assignee_id']) err('สำนวนนี้มีผู้รับผิดชอบแล้ว ไม่สามารถนำเสนอได้');

    // ตรวจ columns ที่อาจยังไม่ได้ migrate (graceful fallback)
    $existCols = $db->query("SHOW COLUMNS FROM case_task_proposals")->fetchAll(PDO::FETCH_COLUMN);
    $hasPropGroups    = in_array('proposed_groups',    $existCols);
    $hasPropPersonnel = in_array('proposed_personnel', $existCols);

    // ยกเลิก proposal เก่าของสำนวนนี้ (ถ้ามี)
    $db->prepare("UPDATE case_task_proposals SET status='changed' WHERE case_id=? AND from_task_no=0 AND status='pending'")
       ->execute([$caseId]);

    $cols   = ['case_id','from_task_no','to_task_no','proposed_officer','proposed_by','propose_note'];
    $vals   = [$caseId, 0, 1, $proposedOfficer, (int)$auth['id'], $note];
    if ($hasPropGroups)    { $cols[] = 'proposed_groups';    $vals[] = $proposedGroups; }
    if ($hasPropPersonnel) { $cols[] = 'proposed_personnel'; $vals[] = $proposedPersonnel; }

    $placeholders = implode(',', array_fill(0, count($cols), '?'));
    try {
        $db->prepare("INSERT INTO case_task_proposals (" . implode(',', $cols) . ") VALUES ($placeholders)")
           ->execute($vals);
    } catch (PDOException $e) {
        err('บันทึกไม่สำเร็จ: ' . $e->getMessage());
    }

    $propId = (int)$db->lastInsertId();
    if (!$propId) err('บันทึกไม่สำเร็จ: ไม่ได้รับ ID กลับมา');

    // เปลี่ยน status เป็น screening เพื่อบอกว่ารอ dir_admin พิจารณา
    $db->prepare("UPDATE cases SET status='screening' WHERE id=? AND status IN ('received','screening')")
       ->execute([$caseId]);

    // เริ่ม SLA ขั้น "เสนอ ผอ.สำนัก" อัตโนมัติ
    startSlaStep($db, $caseId, 'propose_dir');

    notify_role($db, 'dir_admin', $caseId, 'proposal', "📨 หัวหน้าธุรการเสนอsubjectให้พิจารณามอบหมาย: " . case_subject_short($db, $caseId),
        "สำนวน {$caseId}" . ($note ? "\nหมายเหตุ: {$note}" : ''));
    audit('propose_case', $caseId, "นำเสนอ officer={$proposedOfficer}");
    json_out(['id' => $propId, 'ok' => true], 201);
}

/* ====== PATCH /api/proposals.php?id= — dir_legal อนุมัติ / เปลี่ยน ====== */
if ($method === 'PATCH') {
    if (!in_array($auth['role'], ['admin','dir_legal','dir_legal2','dir_legal3','dir_admin'], true)) err('Forbidden', 403);

    $b      = json_decode(file_get_contents('php://input'), true) ?? [];
    $action = $b['action'] ?? 'approve'; // 'approve' | 'change' | 'update_note'

    // อัปเดตข้อสั่งการ (review_note) ของข้อเสนอล่าสุดของสำนวน (หลังอนุมัติแล้ว)
    if ($action === 'update_note') {
        $caseId = trim($b['case_id'] ?? '');
        $note   = trim($b['review_note'] ?? '');
        if ($caseId === '') err('ต้องระบุ case_id');
        if (mb_strlen($note) < 3) err('กรุณาระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร', 422);
        $latest = $db->prepare("SELECT id FROM case_task_proposals WHERE case_id=? AND from_task_no=0 ORDER BY reviewed_at DESC, id DESC LIMIT 1");
        $latest->execute([$caseId]);
        $pid = $latest->fetchColumn();
        if ($pid) $db->prepare("UPDATE case_task_proposals SET review_note=? WHERE id=?")->execute([$note, $pid]);
        audit('update_review_note', $caseId, $note);
        json_out(['ok' => true]);
    }

    $propId = (int)($_GET['id'] ?? 0);
    if (!$propId) err('ต้องระบุ id');

    $prop = $db->prepare('SELECT * FROM case_task_proposals WHERE id=?');
    $prop->execute([$propId]);
    $prop = $prop->fetch();
    if (!$prop || $prop['from_task_no'] !== 0) err('ไม่พบข้อเสนอ', 404);
    if ($prop['status'] !== 'pending') err('ข้อเสนอนี้ถูกดำเนินการแล้ว');

    // direct = ส่งsubjectตรงถึง ผอ.กลุ่ม (ค่าเริ่มต้น) · false = ส่งกลับหัวหน้าธุรการ/เจ้าหน้าที่ ตามขั้นตอนเดิม
    $direct       = !empty($b['direct']);
    $finalOfficer = $direct
        ? (trim((string)($b['final_officer'] ?? '')) ?: null)          // นิติกรที่ ผอ.สำนักระบุ (ว่าง = ให้ ผอ.กลุ่มเลือก)
        : (trim((string)($b['final_officer'] ?? '')) ?: $prop['proposed_officer']);
    $finalGroup   = trim($b['final_group']   ?? '') ?: null;
    $reviewNote   = trim($b['review_note']   ?? '');
    if (mb_strlen($reviewNote) < 3) err('กรุณาระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร', 422);
    $newStatus    = ($action === 'change') ? 'changed' : 'approved';

    // กลุ่มร่วมดำเนินการ (นอกจากกลุ่มหลัก) — เลือกได้หลายกลุ่ม
    $coGroups = [];
    foreach ((array)($b['co_groups'] ?? []) as $g) {
        $g = trim((string)$g);
        if ($g !== '' && $g !== $finalGroup && !in_array($g, $coGroups, true)) $coGroups[] = $g;
    }
    if ($coGroups && !$finalGroup) err('กรุณาเลือกกลุ่มหลักก่อนเพิ่มกลุ่มร่วมดำเนินการ', 422);
    $coLeaders = [];   // name => leader user id
    if ($coGroups) {
        $in = implode(',', array_fill(0, count($coGroups), '?'));
        $cq = $db->prepare("SELECT name, leader_id FROM `groups` WHERE name IN ($in)");
        $cq->execute($coGroups);
        foreach ($cq->fetchAll() as $r) $coLeaders[$r['name']] = $r['leader_id'] ? (int)$r['leader_id'] : null;
        foreach ($coGroups as $g) if (!array_key_exists($g, $coLeaders)) err('ไม่พบกลุ่ม "' . $g . '" ในระบบ', 422);
    }
    // บันทึกกลุ่มร่วม + แจ้ง ผอ.กลุ่มร่วม + ไทม์ไลน์ (เรียกหลังอัปเดตsubjectแล้ว)
    $applyCoGroups = function () use ($db, $prop, $coGroups, $coLeaders, $finalGroup, $reviewNote, $auth) {
        $hasCo = in_array('co_groups', $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN), true);
        if ($hasCo) {
            $db->prepare("UPDATE cases SET co_groups = ? WHERE id = ?")
               ->execute([$coGroups ? json_encode($coGroups, JSON_UNESCAPED_UNICODE) : null, $prop['case_id']]);
        }
        if (!$coGroups) return;
        $cs = $db->prepare('SELECT subject FROM cases WHERE id = ?');
        $cs->execute([$prop['case_id']]);
        $subj = mb_substr($cs->fetchColumn() ?: $prop['case_id'], 0, 60);
        // แต่ละกลุ่มร่วมได้ "subjectย่อย" ของตนเอง — มอบหมายนิติกรแยกกันได้ และรายงานตรงถึง ผอ.สำนัก
        $spawned = [];
        foreach ($coGroups as $g) {
            $kid = null;
            try { $kid = spawnCoGroupCase($db, $prop['case_id'], $g, $reviewNote, (int)$auth['id']); }
            catch (Throwable $e) { error_log('spawnCoGroupCase: ' . $e->getMessage()); }
            if ($kid) { $spawned[] = $kid; continue; }
            if (empty($coLeaders[$g])) continue;
            $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
               ->execute([$coLeaders[$g], $prop['case_id'], 'assigned',
                   "📋 มอบหมายร่วมดำเนินการ: {$subj}",
                   "สำนวน {$prop['case_id']} — กลุ่มหลัก: {$finalGroup} · กลุ่มของท่านร่วมดำเนินการ"]);
        }
        $thYear = date('Y') + 543;
        $mo = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id=?');
        $mo->execute([$prop['case_id']]);
        $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order) VALUES (?,?,?,?,?,?,?,?)")
           ->execute([$prop['case_id'], 'มอบหมายกลุ่มร่วมดำเนินการ', 'Director of the Legal Affairs Office',
               date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
               'กลุ่มหลัก: ' . $finalGroup . ' · ร่วมดำเนินการ: ' . implode(', ', $coGroups) . ($spawned ? ' · แยกเป็นsubject: ' . implode(', ', $spawned) : ''),
               'done', 'users', $mo->fetchColumn()]);
    };

    if ($direct) {
        if (!$finalGroup) err('กรุณาเลือกกลุ่มงานที่จะส่งsubjectถึง ผอ.กลุ่ม', 422);
        $gq = $db->prepare("SELECT g.id, g.name, g.leader_id, u.officer_id AS leader_officer_id
                            FROM `groups` g LEFT JOIN users u ON u.id = g.leader_id WHERE g.name = ? LIMIT 1");
        $gq->execute([$finalGroup]);
        $dGrp = $gq->fetch();
        if (!$dGrp) err('ไม่พบกลุ่ม "' . $finalGroup . '" ในระบบ', 422);
        if (empty($dGrp['leader_id'])) err('กลุ่ม "' . $finalGroup . '" ยังไม่ได้กำหนดหัวหน้ากลุ่ม (ผอ.กลุ่ม) — ตั้งค่าที่หน้าจัดการกลุ่ม หรือเลือก "ส่งกลับไปหาหัวหน้าธุรการ"', 422);
        $caseColsD = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
        if ($finalOfficer && !in_array('lawyer_id', $caseColsD, true)) err('ระบบยังไม่รองรับการระบุนิติกร (ยังไม่ได้ migrate lawyer_id)', 500);
    }

    // ตรวจว่ามีคอลัมน์ final_group แล้วหรือไม่
    $propCols = $db->query("SHOW COLUMNS FROM case_task_proposals")->fetchAll(PDO::FETCH_COLUMN);
    $hasFinalGroup = in_array('final_group', $propCols);

    // อัปเดต proposal
    if ($hasFinalGroup) {
        $db->prepare("
            UPDATE case_task_proposals
            SET status=?, final_officer=?, final_group=?, reviewed_by=?, review_note=?, reviewed_at=NOW()
            WHERE id=?
        ")->execute([$newStatus, $finalOfficer, $finalGroup, (int)$auth['id'], $reviewNote, $propId]);
    } else {
        $db->prepare("
            UPDATE case_task_proposals
            SET status=?, final_officer=?, reviewed_by=?, review_note=?, reviewed_at=NOW()
            WHERE id=?
        ")->execute([$newStatus, $finalOfficer, (int)$auth['id'], $reviewNote, $propId]);
    }

    // ── ส่งตรงถึง ผอ.กลุ่ม: กลุ่ม + (นิติกรที่ระบุไว้ — ผอ.กลุ่มเปลี่ยนได้ก่อนส่ง) + ออกเลขรับภายในกลุ่ม + แจ้ง ผอ.กลุ่ม ──
    if ($direct) {
        $leaderOid = $dGrp['leader_officer_id'] ?: null;   // ผอ.กลุ่มเป็นผู้รับผิดชอบsubject (แทนธุรการ)
        $set = ['assignee_id = ?', 'assigned_group = ?', "status = 'assigned'"];
        $par = [$leaderOid, $finalGroup];
        if (in_array('lawyer_id', $caseColsD, true)) { $set[] = 'lawyer_id = ?'; $par[] = $finalOfficer; }
        $par[] = $prop['case_id'];
        $db->prepare('UPDATE cases SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($par);

        $oname = null;
        if ($finalOfficer) {
            $on = $db->prepare('SELECT name FROM officers WHERE id=?');
            $on->execute([$finalOfficer]);
            $oname = $on->fetchColumn() ?: $finalOfficer;
        }
        $thYear = date('Y') + 543;
        $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id=?');
        $maxOrd->execute([$prop['case_id']]);
        $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order) VALUES (?,?,?,?,?,?,?,?)")
           ->execute([
               $prop['case_id'], 'มอบหมายสั่งการ — ส่งตรงถึง ผอ.กลุ่ม', 'Director of the Legal Affairs Office',
               date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
               "มอบ {$finalGroup}" . ($oname ? " · นิติกรที่เสนอ: {$oname}" : ' · ให้ ผอ.กลุ่มพิจารณาเลือกนิติกร'),
               'done', 'gavel', $maxOrd->fetchColumn(),
           ]);

        $applyCoGroups();
        startSlaStep($db, $prop['case_id'], slaKeyForCase($db, $prop['case_id'], 'propose_group'));
        $r = issueGroupReceipt($db, $prop['case_id'], $reviewNote, (int)$auth['id'],
                               'ส่งsubjectถึงผู้อำนวยการกลุ่ม', 'Director of the Legal Affairs Office');

        audit('approve_proposal', $prop['case_id'], "proposal={$propId} direct group={$finalGroup} lawyer=" . ($finalOfficer ?: '-') . " recv={$r['recv_no']}");
        json_out(['ok' => true, 'case_id' => $prop['case_id'], 'direct' => true, 'recv_no' => $r['recv_no']]);
    }

    // มอบหมายสำนวนจริง (ขั้นตอนเดิม: ส่งให้เจ้าหน้าที่/ธุรการ แล้วเกษียนto  ผอ.กลุ่ม)
    if ($finalOfficer) {
        $caseCols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
        $hasAssignedGroup = in_array('assigned_group', $caseCols);
        if ($hasAssignedGroup) {
            $db->prepare("UPDATE cases SET assignee_id=?, assigned_group=?, status='assigned' WHERE id=?")->execute([$finalOfficer, $finalGroup, $prop['case_id']]);
        } else {
            $db->prepare("UPDATE cases SET assignee_id=?, status='assigned' WHERE id=?")->execute([$finalOfficer, $prop['case_id']]);
        }

        // บันทึก event
        $thYear = date('Y') + 543;
        $oname = $db->prepare('SELECT name FROM officers WHERE id=?');
        $oname->execute([$finalOfficer]);
        $oname = $oname->fetchColumn() ?: $finalOfficer;

        $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id=?');
        $maxOrd->execute([$prop['case_id']]);
        $ord = $maxOrd->fetchColumn();

        $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order) VALUES (?,?,?,?,?,?,?,?)")
           ->execute([
               $prop['case_id'], 'มอบหมายผู้รับผิดชอบ', 'Director, Legal Affairs Group',
               date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
               "อนุมัติมอบหมาย {$oname} (เสนอโดยหัวหน้าธุรการ)" . ($reviewNote ? " · {$reviewNote}" : ''),
               'done', 'gavel', $ord,
           ]);
    }

    $applyCoGroups();

    // เริ่ม SLA ขั้น "เสนอ ผอ.กลุ่ม" อัตโนมัติ เมื่อ clerk ได้รับมอบหมาย
    // (clerk จะเสร็จขั้นนี้เมื่อเกษียนsubjectถึง ผอ.กลุ่ม)
    if ($finalOfficer) {
        startSlaStep($db, $prop['case_id'], slaKeyForCase($db, $prop['case_id'], 'propose_group'));
    }

    // แจ้งผู้ได้รับมอบหมาย + ผู้เสนอ (หัวหน้าธุรการ) ทราบผลการพิจารณา
    $subjN = case_subject_short($db, $prop['case_id']);
    if ($finalOfficer) {
        notify_officer($db, $finalOfficer, $prop['case_id'], 'assigned', "📋 ได้รับมอบหมายสำนวน: {$subjN}",
            "สำนวน {$prop['case_id']}" . ($finalGroup ? " · {$finalGroup}" : '') . ($reviewNote ? "\nข้อสั่งการ: {$reviewNote}" : ''));
    }
    if ((int)$prop['proposed_by'] !== (int)$auth['id']) {
        notify_user($db, $prop['proposed_by'], $prop['case_id'], $finalOfficer ? 'proposal' : 'return',
            ($finalOfficer ? "✅ ผอ.สำนักพิจารณาข้อเสนอแล้ว: " : "↩️ ผอ.สำนักส่งsubjectกลับ: ") . $subjN,
            ($reviewNote ? "ข้อสั่งการ: {$reviewNote}" : "สำนวน {$prop['case_id']}"));
    }
    audit('approve_proposal', $prop['case_id'], "proposal={$propId} final={$finalOfficer}");
    json_out(['ok' => true, 'case_id' => $prop['case_id']]);
}

err('Method not allowed', 405);
