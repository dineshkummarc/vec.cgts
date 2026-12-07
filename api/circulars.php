<?php
/**
 * api/circulars.php — หนังสือเวียน
 *
 *   GET                 รายการทั้งหมด (ผู้ใช้ทุกคนที่เข้าสู่ระบบ) + สถานะอ่านของฉัน + จำนวนผู้อ่าน
 *   GET    ?id=         รายละเอียด + ไฟล์แนบ + รายชื่อผู้อ่าน — บันทึกว่าฉันอ่านแล้ว
 *   POST   {subject, detail?, channel?, agency?, priority?, tmp_files?[]}
 *                       เวียนหนังสือ → แจ้งเตือนผู้ใช้ที่เปิดใช้งานทุกคน
 *   POST   {case_id}    เวียนสำนวนที่นำเข้าแล้ว (ใช้หัวข้อ/รายละเอียด/ไฟล์ของสำนวน) — เวียนได้ครั้งเดียวto สำนวน
 *   DELETE ?id=         ลบ (ผู้เวียนหรือ admin)
 *
 * ไฟล์แนบเสิร์ฟผ่าน api/file.php?circular=<stored_name>
 */
require_once __DIR__ . '/_common.php';

$actor  = require_auth();
$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];
$id     = isset($_GET['id']) ? (int)$_GET['id'] : 0;
$me     = (int)$actor['id'];

if (!(bool)$db->query("SHOW TABLES LIKE 'circulars'")->fetchColumn())
    err('ฐานข้อมูลยังไม่รองรับหนังสือเวียน — กรุณาอัปเดตโครงสร้างฐานข้อมูลที่หน้าตั้งค่าระบบ', 409);

$HAS_CASE_COL = in_array('case_id', $db->query("SHOW COLUMNS FROM circulars")->fetchAll(PDO::FETCH_COLUMN), true);

function circ_files(PDO $db, int $cid): array {
    $st = $db->prepare('SELECT id, filename AS n, stored_name AS sn, size_label AS s FROM circular_files WHERE circular_id = ? ORDER BY id');
    $st->execute([$cid]);
    return $st->fetchAll();
}

/* ---------- รายละเอียด ---------- */
if ($method === 'GET' && $id) {
    $st = $db->prepare('SELECT c.*, u.display_name AS created_by_name FROM circulars c LEFT JOIN users u ON u.id = c.created_by WHERE c.id = ?');
    $st->execute([$id]);
    $c = $st->fetch();
    if (!$c) err('ไม่พบหนังสือเวียน', 404);

    // อ่านแล้ว (ระหว่างสวมสิทธิ์ไม่บันทึก เพื่อไม่ให้สถานะของผู้ใช้จริงเพี้ยน)
    if (empty($_SESSION['impersonator_id'])) {
        $db->prepare('INSERT IGNORE INTO circular_reads (circular_id, user_id) VALUES (?, ?)')->execute([$id, $me]);
        $db->prepare("UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND notif_type = 'circular' AND case_id = ? AND read_at IS NULL")
           ->execute([$me, 'CIR-' . $id]);
    }

    $rd = $db->prepare('SELECT u.id, u.display_name, r.read_at FROM circular_reads r JOIN users u ON u.id = r.user_id WHERE r.circular_id = ? ORDER BY r.read_at');
    $rd->execute([$id]);
    $c['files']      = circ_files($db, $id);
    $c['case']       = null;
    if (!empty($c['case_id'])) {   // ไฟล์ของสำนวนที่เวียน (เปิดผ่าน file.php?case=)
        $cs = $db->prepare('SELECT id, subject, status, cls FROM cases WHERE id = ?');
        $cs->execute([$c['case_id']]);
        if ($case = $cs->fetch()) {
            $cf = $db->prepare('SELECT id, filename AS n, stored_name AS sn, size_label AS s FROM case_files WHERE case_id = ? ORDER BY id');
            $cf->execute([$case['id']]);
            $case['files'] = $cf->fetchAll();
            $c['case'] = $case;
        }
    }
    $c['readers']    = $rd->fetchAll();
    $c['recipients'] = (int)$db->query('SELECT COUNT(*) FROM users WHERE active = 1')->fetchColumn();
    $c['can_delete'] = $actor['role'] === 'admin' || (int)$c['created_by'] === $me;
    audit('circular_view', (string)$id);
    json_out($c);
}

/* ---------- รายการ ---------- */
if ($method === 'GET') {
    $st = $db->prepare(
        "SELECT c.id, c.subject, c.channel, c.agency, c.priority, c.created_by, c.created_at, " . ($HAS_CASE_COL ? 'c.case_id' : 'NULL AS case_id') . ",
                " . ((bool)$db->query("SHOW COLUMNS FROM circulars LIKE 'orig_doc_no'")->fetch() ? 'c.orig_doc_no' : 'NULL AS orig_doc_no') . ",
                (SELECT COUNT(*) FROM case_files cf WHERE " . ($HAS_CASE_COL ? 'cf.case_id = c.case_id' : '0') . ") AS case_file_count,
                u.display_name AS created_by_name,
                (SELECT COUNT(*) FROM circular_files f WHERE f.circular_id = c.id) AS file_count,
                (SELECT COUNT(*) FROM circular_reads r WHERE r.circular_id = c.id) AS read_count,
                (SELECT r.read_at FROM circular_reads r WHERE r.circular_id = c.id AND r.user_id = ?) AS my_read_at
           FROM circulars c LEFT JOIN users u ON u.id = c.created_by
          ORDER BY c.created_at DESC, c.id DESC
          LIMIT 500"
    );
    $st->execute([$me]);
    json_out([
        'items'      => $st->fetchAll(),
        'recipients' => (int)$db->query('SELECT COUNT(*) FROM users WHERE active = 1')->fetchColumn(),
    ]);
}

/* ---------- เวียนหนังสือ ---------- */
if ($method === 'POST') {
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    $caseId = trim((string)($b['case_id'] ?? ''));
    if ($caseId !== '') {
        if (!$HAS_CASE_COL) err('ฐานข้อมูลยังไม่รองรับการเวียนสำนวน — กรุณาอัปเดตโครงสร้างฐานข้อมูลที่หน้าตั้งค่าระบบ', 409);
        $cs = $db->prepare('SELECT * FROM cases WHERE id = ?');
        $cs->execute([$caseId]);
        $case = $cs->fetch();
        if (!$case) err('ไม่พบสำนวน', 404);
        // เจ้าหน้าที่/ธุรการ: เวียนได้เฉพาะsubjectที่ตัวเองเห็น (รับผิดชอบ หรือเป็นผู้นำเข้า) — ตรงกับตัวกรองใน cases.php
        if (in_array($actor['role'], ['officer', 'secretary', 'clerk'], true)) {
            $oid = $db->prepare('SELECT officer_id FROM users WHERE id = ?');
            $oid->execute([$me]);
            $myOfficer = (string)($oid->fetchColumn() ?: '');
            $mine = (int)$case['created_by'] === $me
                 || ($myOfficer !== '' && in_array($myOfficer, [(string)$case['assignee_id'], (string)$case['lawyer_id']], true));
            if (!$mine) err('เวียนได้เฉพาะsubjectที่อยู่ในความรับผิดชอบของท่าน', 403);
        }
        $ex = $db->prepare('SELECT id FROM circulars WHERE case_id = ? LIMIT 1');
        $ex->execute([$caseId]);
        if ($ex->fetchColumn()) err('สำนวนนี้เวียนหนังสือแล้ว', 409);
        $b = ['subject' => $b['subject'] ?? $case['subject'], 'detail' => $b['detail'] ?? $case['detail'],
              'channel' => $case['channel'], 'agency' => $case['agency'], 'priority' => $case['priority'], 'tmp_files' => [],
              'orig_doc_no' => $case['orig_doc_no'] ?? null];
    }
    $subject = trim((string)($b['subject'] ?? ''));
    if ($subject === '') err('กรุณาระบุหัวข้อsubject');
    if (mb_strlen($subject) > 300) err('หัวข้อsubjectยาวเกิน 300 ตัวอักษร');
    $priority = in_array($b['priority'] ?? '', ['ปกติ', 'ด่วน', 'ด่วนมาก', 'ด่วนที่สุด'], true) ? $b['priority'] : 'ปกติ';

    $db->beginTransaction();
    try {
        $vals = [$subject, trim((string)($b['detail'] ?? '')) ?: null,
                 mb_substr(trim((string)($b['channel'] ?? '')), 0, 200) ?: null,
                 mb_substr(trim((string)($b['agency'] ?? '')), 0, 200) ?: null,
                 $priority, $me];
        if ($caseId !== '') {
            $db->prepare('INSERT INTO circulars (subject, detail, channel, agency, priority, created_by, case_id) VALUES (?,?,?,?,?,?,?)')
               ->execute([...$vals, $caseId]);
        } else {
            $db->prepare('INSERT INTO circulars (subject, detail, channel, agency, priority, created_by) VALUES (?,?,?,?,?,?)')->execute($vals);
        }
        $cid = (int)$db->lastInsertId();
        $origNo = mb_substr(trim((string)($b['orig_doc_no'] ?? '')), 0, 100);
        if ($origNo !== '') {
            try { $db->prepare('UPDATE circulars SET orig_doc_no = ? WHERE id = ?')->execute([$origNo, $cid]); } catch (Throwable) {}
        }

        // ย้ายไฟล์จาก uploads/tmp (อัปโหลดผ่าน upload_tmp.php) → uploads/
        $tmpDir  = __DIR__ . '/../uploads/tmp/';
        $destDir = __DIR__ . '/../uploads/';
        $insF = $db->prepare('INSERT INTO circular_files (circular_id, filename, stored_name, size_label) VALUES (?,?,?,?)');
        foreach ((array)($b['tmp_files'] ?? []) as $tf) {
            $tmp = (string)($tf['tmp'] ?? '');
            if (!preg_match('/^[0-9a-f]{32}\.[a-z]{2,4}$/', $tmp) || !is_file($tmpDir . $tmp)) continue;
            if (!@rename($tmpDir . $tmp, $destDir . $tmp)) continue;
            $insF->execute([$cid, mb_substr(basename((string)($tf['orig'] ?? 'document')), 0, 255), $tmp, mb_substr((string)($tf['size'] ?? ''), 0, 30)]);
        }

        // ผู้เวียนถือว่าอ่านแล้ว · แจ้งเตือนผู้ใช้ที่เปิดใช้งานทุกคน
        $db->prepare('INSERT IGNORE INTO circular_reads (circular_id, user_id) VALUES (?, ?)')->execute([$cid, $me]);
        $title = ($priority !== 'ปกติ' ? "[{$priority}] " : '') . 'หนังสือเวียน: ' . mb_substr($subject, 0, 250);
        $body  = trim(implode(' · ', array_filter([trim((string)($b['channel'] ?? '')), trim((string)($b['agency'] ?? ''))]))) ?: null;
        $n = $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body)
                           SELECT id, ?, 'circular', ?, ? FROM users WHERE active = 1 AND id <> ?");
        $n->execute(['CIR-' . $cid, $title, $body, $me]);
        $notified = $n->rowCount();
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        err('เวียนหนังสือไม่สำเร็จ: ' . $e->getMessage(), 500);
    }
    audit('circular_create', (string)$cid, ($caseId !== '' ? "สำนวน {$caseId} · " : '') . "แจ้งเตือน {$notified} คน: " . mb_substr($subject, 0, 100));
    json_out(['ok' => true, 'id' => $cid, 'notified' => $notified], 201);
}

/* ---------- ลบ ---------- */
if ($method === 'DELETE' && $id) {
    $st = $db->prepare('SELECT created_by, subject FROM circulars WHERE id = ?');
    $st->execute([$id]);
    $c = $st->fetch();
    if (!$c) err('ไม่พบหนังสือเวียน', 404);
    if ($actor['role'] !== 'admin' && (int)$c['created_by'] !== $me) err('ลบได้เฉพาะผู้เวียนหรือผู้ดูแลระบบ', 403);
    $uploadDir = __DIR__ . '/../uploads/';
    foreach (circ_files($db, $id) as $f) {
        $p = $uploadDir . basename($f['sn']);
        if (is_file($p)) @unlink($p);
    }
    $db->prepare('DELETE FROM circulars WHERE id = ?')->execute([$id]);
    $db->prepare("DELETE FROM notifications WHERE notif_type = 'circular' AND case_id = ?")->execute(['CIR-' . $id]);
    audit('circular_delete', (string)$id, mb_substr($c['subject'], 0, 100));
    json_out(['ok' => true]);
}

err('Method not allowed', 405);
