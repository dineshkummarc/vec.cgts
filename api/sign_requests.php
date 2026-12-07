<?php
/* ============================================================
   api/sign_requests.php — ขอให้ลงนามto กันหลายคนตามลำดับ (ฟีเจอร์ทดลอง — ระยะ 2)

   GET  ?count=1         → { pending }  จำนวนเอกสารที่รอผู้ใช้ลงนาม (badge เมนู)
   GET  ?mine=1          → { ready, pending:[…], sent:[…] }  รอฉันลงนาม + คำขอที่ฉันส่ง
   GET  ?case=<id>       → { ready, items:[…] }  คำขอลงนามทั้งหมดของsubject
   GET  ?signers=1       → { users:[{id,display_name,role,group_name}] }  ผู้ใช้ที่เลือกเป็นผู้ลงนามได้
   POST { file_id, signers:[user_id…], message }  → สร้างคำขอ (ผู้ลงนามคนแรกได้รับแจ้งเตือน)
   PATCH ?id=<request>  { action:'cancel' }            ผู้ขอ/admin ยกเลิก
                        { action:'reject', note }      ผู้ลงนามที่ถึงลำดับ ส่งคืนไม่ลงนาม
   การลงนามจริงทำที่ api/file_sign.php (ส่ง request_step)
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_sign.php';

$auth   = require_auth();
$db     = getDB();
$uid    = (int)$auth['id'];
$method = $_SERVER['REQUEST_METHOD'];
$ready  = sign_phase2_ready($db);
const SIGN_REQ_MAX_SIGNERS = 10;

function sreq_steps(PDO $db, array $reqIds): array {
    if (!$reqIds) return [];
    $in = implode(',', array_fill(0, count($reqIds), '?'));
    $q = $db->prepare("SELECT s.id, s.request_id, s.step_no, s.user_id, s.status, s.note, s.acted_at, s.signed_file_id, u.display_name AS name
                         FROM sign_request_steps s LEFT JOIN users u ON u.id = s.user_id
                        WHERE s.request_id IN ($in) ORDER BY s.request_id, s.step_no");
    $q->execute(array_values($reqIds));
    $out = [];
    foreach ($q->fetchAll() as $r) {
        foreach (['id', 'request_id', 'step_no', 'user_id', 'signed_file_id'] as $k) $r[$k] = $r[$k] === null ? null : (int)$r[$k];
        $out[$r['request_id']][] = $r;
    }
    return $out;
}

function sreq_rows(PDO $db, string $where, array $params, int $limit = 100): array {
    $q = $db->prepare("SELECT r.id, r.case_id, r.root_file_id, r.current_file_id, r.created_by, r.message, r.status, r.created_at, r.finished_at,
                              u.display_name AS created_by_name, f.filename AS root_name, c.subject
                         FROM sign_requests r
                         LEFT JOIN users u ON u.id = r.created_by
                         LEFT JOIN case_files f ON f.id = r.root_file_id
                         LEFT JOIN cases c ON c.id = r.case_id
                        WHERE $where ORDER BY r.id DESC LIMIT $limit");
    $q->execute($params);
    $rows = $q->fetchAll();
    $steps = sreq_steps($db, array_map(fn($r) => (int)$r['id'], $rows));
    foreach ($rows as &$r) {
        foreach (['id', 'root_file_id', 'current_file_id', 'created_by'] as $k) $r[$k] = (int)$r[$k];
        $r['steps'] = $steps[$r['id']] ?? [];
    }
    return $rows;
}

/* ───────────────────────── GET ───────────────────────── */
if ($method === 'GET') {
    if (isset($_GET['count'])) {
        if (!$ready) json_out(['pending' => 0]);
        $q = $db->prepare("SELECT COUNT(*) FROM sign_request_steps s JOIN sign_requests r ON r.id = s.request_id
                            WHERE s.user_id = ? AND s.status = 'pending' AND r.status = 'pending'");
        $q->execute([$uid]);
        json_out(['pending' => (int)$q->fetchColumn()]);
    }

    if (isset($_GET['signers'])) {
        $q = $db->query("SELECT id, display_name, role, group_name FROM users WHERE active = 1 AND role IS NOT NULL ORDER BY display_name");
        json_out(['users' => array_map(fn($u) => ['id' => (int)$u['id']] + $u, $q->fetchAll())]);
    }

    if (isset($_GET['mine'])) {
        if (!$ready) json_out(['ready' => false, 'pending' => [], 'sent' => []]);
        $q = $db->prepare("SELECT s.id AS step_id, s.step_no, r.id AS request_id, r.case_id, r.message, r.created_at,
                                  u.display_name AS created_by_name, c.subject,
                                  f.id AS file_id, f.filename AS file_name, f.stored_name AS file_sn, f.kind AS file_kind,
                                  (SELECT COUNT(*) FROM sign_request_steps x WHERE x.request_id = r.id) AS total_steps
                             FROM sign_request_steps s
                             JOIN sign_requests r ON r.id = s.request_id
                             LEFT JOIN users u ON u.id = r.created_by
                             LEFT JOIN cases c ON c.id = r.case_id
                             LEFT JOIN case_files f ON f.id = r.current_file_id
                            WHERE s.user_id = ? AND s.status = 'pending' AND r.status = 'pending'
                            ORDER BY r.created_at");
        $q->execute([$uid]);
        $pending = [];
        foreach ($q->fetchAll() as $r) {
            $pending[] = [
                'step_id' => (int)$r['step_id'], 'step_no' => (int)$r['step_no'], 'total_steps' => (int)$r['total_steps'],
                'request_id' => (int)$r['request_id'], 'case_id' => $r['case_id'], 'subject' => $r['subject'],
                'message' => $r['message'], 'created_at' => $r['created_at'], 'created_by_name' => $r['created_by_name'],
                'file' => ['id' => (int)$r['file_id'], 'n' => $r['file_name'], 'sn' => $r['file_sn'], 'kind' => $r['file_kind']],
                'prior' => sign_prior_stamps($db, (int)$r['file_id']),
            ];
        }
        json_out(['ready' => true, 'pending' => $pending, 'sent' => sreq_rows($db, 'r.created_by = ?', [$uid], 50)]);
    }

    if (isset($_GET['case'])) {
        $caseId = (string)$_GET['case'];
        if (!$ready) json_out(['ready' => false, 'items' => []]);
        if (!sign_can_access_case($db, $auth, $caseId)) {
            // ผู้ที่ถูกขอให้ลงนามในsubjectนี้ เห็นคำขอของตนได้
            $q = $db->prepare("SELECT COUNT(*) FROM sign_request_steps s JOIN sign_requests r ON r.id = s.request_id WHERE r.case_id = ? AND s.user_id = ?");
            $q->execute([$caseId, $uid]);
            if (!(int)$q->fetchColumn()) err('ไม่มีสิทธิ์', 403);
        }
        json_out(['ready' => true, 'items' => sreq_rows($db, 'r.case_id = ?', [$caseId])]);
    }

    err('ต้องระบุ ?mine=1, ?case=, ?count=1 หรือ ?signers=1');
}

if (!$ready) err('ระบบยังไม่รองรับคำขอลงนาม (รอปรับโครงสร้างฐานข้อมูล — โหลดหน้าระบบใหม่)', 409);
$body = json_decode(file_get_contents('php://input'), true) ?: [];
$me   = sign_user_name($db, $uid);

/* ───────────────────────── POST: สร้างคำขอ ───────────────────────── */
if ($method === 'POST') {
    $fileId  = (int)($body['file_id'] ?? 0);
    $message = trim((string)($body['message'] ?? ''));
    if (mb_strlen($message) > 1000) err('ข้อความถึงผู้ลงนามยาวเกิน 1,000 ตัวอักษร', 422);

    $q = $db->prepare("SELECT id, case_id, filename, stored_name, kind, parent_file_id FROM case_files WHERE id = ?");
    $q->execute([$fileId]);
    $f = $q->fetch();
    if (!$f) err('ไม่พบไฟล์', 404);
    if (!preg_match('/\.(pdf|jpe?g|png|webp|gif|bmp)$/i', (string)$f['stored_name'])) err('ขอลงนามได้เฉพาะไฟล์ PDF หรือรูปภาพ', 422);
    if (!sign_can_access_case($db, $auth, $f['case_id'])) err('ไม่มีสิทธิ์ในsubjectนี้', 403);
    $rootId = ($f['kind'] === 'signed' && $f['parent_file_id']) ? (int)$f['parent_file_id'] : (int)$f['id'];

    $dup = $db->prepare("SELECT COUNT(*) FROM sign_requests WHERE root_file_id = ? AND status = 'pending'");
    $dup->execute([$rootId]);
    if ((int)$dup->fetchColumn()) err('ไฟล์นี้มีคำขอลงนามที่ยังไม่เสร็จอยู่แล้ว — ยกเลิกคำขอเดิมก่อนสร้างใหม่', 409);

    $ids = [];
    foreach ((array)($body['signers'] ?? []) as $v) { $v = (int)$v; if ($v > 0 && !in_array($v, $ids, true)) $ids[] = $v; }
    if (!$ids) err('กรุณาเลือกผู้ลงนามอย่างน้อย 1 คน', 422);
    if (count($ids) > SIGN_REQ_MAX_SIGNERS) err('เลือกผู้ลงนามได้ไม่เกิน ' . SIGN_REQ_MAX_SIGNERS . ' คน', 422);
    $in = implode(',', array_fill(0, count($ids), '?'));
    $uq = $db->prepare("SELECT id, display_name FROM users WHERE active = 1 AND role IS NOT NULL AND id IN ($in)");
    $uq->execute($ids);
    $names = [];
    foreach ($uq->fetchAll() as $u) $names[(int)$u['id']] = $u['display_name'];
    if (count($names) !== count($ids)) err('มีผู้ลงนามที่ไม่พบหรือถูกปิดการใช้งาน', 422);

    $db->beginTransaction();
    try {
        $db->prepare("INSERT INTO sign_requests (case_id, root_file_id, current_file_id, created_by, message) VALUES (?,?,?,?,?)")
           ->execute([$f['case_id'], $rootId, (int)$f['id'], $uid, $message !== '' ? $message : null]);
        $reqId = (int)$db->lastInsertId();
        $ins = $db->prepare("INSERT INTO sign_request_steps (request_id, step_no, user_id, status) VALUES (?,?,?,?)");
        foreach ($ids as $i => $sid) $ins->execute([$reqId, $i + 1, $sid, $i === 0 ? 'pending' : 'waiting']);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        err('สร้างคำขอลงนามไม่สำเร็จ', 500);
    }

    notify_user($db, $ids[0], $f['case_id'], 'sign_request', 'ขอให้ลงนามเอกสาร',
        "{$f['filename']} — จาก {$me}" . ($message !== '' ? ": {$message}" : ''));
    $order = implode(' → ', array_map(fn($i) => $names[$i], $ids));
    sign_timeline($db, $f['case_id'], 'ขอให้ลงนามเอกสาร', $me, "ไฟล์: {$f['filename']}\nลำดับผู้ลงนาม: {$order}" . ($message !== '' ? "\nข้อความ: {$message}" : ''), 'send');
    audit('sign_request_create', $f['case_id'], "request={$reqId} file={$f['id']} signers=" . implode(',', $ids));
    json_out(['ok' => true, 'id' => $reqId], 201);
}

/* ───────────────────────── PATCH: ยกเลิก / ส่งคืน ───────────────────────── */
if ($method === 'PATCH') {
    $id = (int)($_GET['id'] ?? 0);
    $q = $db->prepare("SELECT r.*, f.filename FROM sign_requests r LEFT JOIN case_files f ON f.id = r.root_file_id WHERE r.id = ?");
    $q->execute([$id]);
    $req = $q->fetch();
    if (!$req) err('ไม่พบคำขอลงนาม', 404);
    if ($req['status'] !== 'pending') err('คำขอนี้สิ้นสุดแล้ว', 409);
    $action = (string)($body['action'] ?? '');

    if ($action === 'cancel') {
        if ((int)$req['created_by'] !== $uid && $auth['role'] !== 'admin') err('ยกเลิกได้เฉพาะผู้ขอลงนาม', 403);
        $db->prepare("UPDATE sign_requests SET status = 'cancelled', finished_at = NOW() WHERE id = ?")->execute([$id]);
        $db->prepare("UPDATE sign_request_steps SET status = 'cancelled' WHERE request_id = ? AND status IN ('waiting','pending')")->execute([$id]);
        sign_timeline($db, $req['case_id'], 'ยกเลิกคำขอลงนาม', $me, "ไฟล์: {$req['filename']}", 'x');
        audit('sign_request_cancel', $req['case_id'], "request={$id}");
        json_out(['ok' => true]);
    }

    if ($action === 'reject') {
        $note = trim((string)($body['note'] ?? ''));
        if ($note === '') err('กรุณาระบุเหตุผลที่ส่งคืน', 422);
        if (mb_strlen($note) > 1000) err('เหตุผลยาวเกิน 1,000 ตัวอักษร', 422);
        $st = $db->prepare("SELECT id FROM sign_request_steps WHERE request_id = ? AND user_id = ? AND status = 'pending'");
        $st->execute([$id, $uid]);
        $stepId = (int)$st->fetchColumn();
        if (!$stepId) err('ยังไม่ถึงลำดับลงนามของท่าน', 403);
        $db->prepare("UPDATE sign_request_steps SET status = 'rejected', note = ?, acted_at = NOW() WHERE id = ?")->execute([$note, $stepId]);
        $db->prepare("UPDATE sign_request_steps SET status = 'cancelled' WHERE request_id = ? AND status = 'waiting'")->execute([$id]);
        $db->prepare("UPDATE sign_requests SET status = 'rejected', finished_at = NOW() WHERE id = ?")->execute([$id]);
        notify_user($db, (int)$req['created_by'], $req['case_id'], 'sign_rejected', 'เอกสารถูกส่งคืน (ไม่ลงนาม)', "{$req['filename']} — {$me}: {$note}");
        sign_timeline($db, $req['case_id'], 'ส่งคืนเอกสาร (ไม่ลงนาม)', $me, "ไฟล์: {$req['filename']}\nเหตุผล: {$note}", 'x');
        audit('sign_request_reject', $req['case_id'], "request={$id} step={$stepId}");
        json_out(['ok' => true]);
    }

    err('action ไม่ถูกต้อง', 422);
}

err('Method not allowed', 405);
