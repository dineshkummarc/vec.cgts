<?php
/* ============================================================
   api/file_sign.php — ลงนามด้วยลายเซ็นพร้อมข้อสั่งการ ในไฟล์ PDF / รูปภาพ (ฟีเจอร์ทดลอง — ไม่บังคับในขั้นตอนงาน)

   POST multipart:
     file_id       — ไฟล์ที่นำมาลงนาม (ต้นฉบับ หรือฉบับลงนามก่อนหน้า เพื่อลงนามต่อ)
     signature_id  — ลายเซ็นของผู้ลงนามที่ใช้ (ต้องเป็นของผู้ใช้เอง)
     password      — ยืนยันรหัสผ่านทุกครั้งที่ลงนาม
     note          — ข้อสั่งการ (อาจว่างได้)
     meta          — JSON ตำแหน่ง/ขนาดกล่องลงนาม (บันทึกเพื่อตรวจสอบย้อนหลัง)
     file          — ไฟล์ที่ประทับกล่องลงนามแล้ว (ประกอบในเบราว์เซอร์ด้วย pdf-lib / canvas)

   ไฟล์ต้นฉบับไม่ถูกแก้ไขหรือเขียนทับเด็ดขาด — ทุกการลงนามสร้าง "ฉบับลงนาม" ใหม่ใน case_files
   (kind='signed', parent_file_id = ต้นฉบับ, source_file_id = ไฟล์ที่นำมาลงนาม) พร้อม SHA-256 ของทั้งสองไฟล์
   ============================================================ */
require_once __DIR__ . '/_common.php';

$auth = require_auth();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);
$db  = getDB();
$uid = (int)$auth['id'];

$cols = $db->query("SHOW COLUMNS FROM case_files")->fetchAll(PDO::FETCH_COLUMN);
if (!in_array('kind', $cols, true)) err('ระบบยังไม่รองรับการลงนาม (รอปรับโครงสร้างฐานข้อมูล — โหลดหน้าระบบใหม่)', 409);

$fileId = (int)($_POST['file_id'] ?? 0);
$sigId  = (int)($_POST['signature_id'] ?? 0);
$pass   = (string)($_POST['password'] ?? '');
$note   = trim((string)($_POST['note'] ?? ''));
$metaIn = json_decode((string)($_POST['meta'] ?? '{}'), true);
if (!$fileId) err('ต้องระบุไฟล์ที่ลงนาม', 422);
if (mb_strlen($note) > 2000) err('ข้อสั่งการยาวเกิน 2,000 ตัวอักษร', 422);

/* ── ไฟล์ต้นทาง + สิทธิ์เข้าถึงเรื่อง ── */
$q = $db->prepare("SELECT f.*, c.assignee_id, c.subject FROM case_files f JOIN cases c ON c.id = f.case_id WHERE f.id = ?");
$q->execute([$fileId]);
$src = $q->fetch();
if (!$src) err('ไม่พบไฟล์', 404);
$caseId = $src['case_id'];

if (in_array($auth['role'], ['officer', 'secretary'], true)) {   // นิติกร/เจ้าหน้าที่: เฉพาะเรื่องของตน
    $o = $db->prepare("SELECT officer_id FROM users WHERE id = ?");
    $o->execute([$uid]);
    $myOfficer = (string)($o->fetchColumn() ?: '');
    $lw = '';
    try { $l = $db->prepare("SELECT lawyer_id FROM cases WHERE id = ?"); $l->execute([$caseId]); $lw = (string)($l->fetchColumn() ?: ''); } catch (Throwable) {}
    if ($myOfficer === '' || !in_array($myOfficer, [(string)$src['assignee_id'], $lw], true)) err('ไม่มีสิทธิ์ลงนามในไฟล์ของเรื่องนี้', 403);
}

$srcExt = strtolower(pathinfo((string)$src['stored_name'], PATHINFO_EXTENSION));
if (!in_array($srcExt, ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'], true)) err('ลงนามได้เฉพาะไฟล์ PDF หรือรูปภาพ', 422);

/* ── ยืนยันตัวตน ── */
if ($pass === '') err('กรุณายืนยันรหัสผ่านเพื่อลงนาม', 422);
$pw = $db->prepare("SELECT password_hash, display_name FROM users WHERE id = ? AND active = 1");
$pw->execute([$uid]);
$me = $pw->fetch();
if (!$me || !password_verify($pass, $me['password_hash'])) {
    audit('file_sign_denied', $caseId, "file={$fileId} รหัสผ่านไม่ถูกต้อง");
    err('รหัสผ่านไม่ถูกต้อง', 403);
}
$sg = $db->prepare("SELECT label FROM user_signatures WHERE id = ? AND user_id = ?");
$sg->execute([$sigId, $uid]);
$sigLabel = $sg->fetchColumn();
if ($sigLabel === false) err('ไม่พบลายเซ็นที่เลือก', 422);

/* ── ไฟล์ที่ลงนามแล้ว: ตรวจชนิดตามเนื้อไฟล์ ── */
$up  = upload_take('file');
$tmp = $up['tmp_name'];
$head = (string)file_get_contents($tmp, false, null, 0, 8);
if ($srcExt === 'pdf') {
    if (strncmp($head, '%PDF-', 5) !== 0) err('ไฟล์ที่ลงนามไม่ใช่ PDF', 422);
    $outExt = 'pdf';
} else {
    $info = @getimagesize($tmp);
    $outExt = match ($info['mime'] ?? '') { 'image/jpeg' => 'jpg', 'image/png' => 'png', default => null };
    if (!$outExt) err('ไฟล์ที่ลงนามต้องเป็น JPEG หรือ PNG', 422);
}

$uploadDir  = __DIR__ . '/../uploads/';
$storedName = bin2hex(random_bytes(16)) . '.' . $outExt;
if (!move_uploaded_file($tmp, $uploadDir . $storedName)) err('บันทึกไฟล์ล้มเหลว', 500);

$srcPath = $uploadDir . basename((string)$src['stored_name']);
$srcHash = is_file($srcPath) ? hash_file('sha256', $srcPath) : null;
$newHash = hash_file('sha256', $uploadDir . $storedName);
$size    = filesize($uploadDir . $storedName);
$sizeLabel = $size >= 1048576 ? round($size / 1048576, 1) . ' MB' : round($size / 1024, 0) . ' KB';

// ต้นฉบับ (root) — ถ้าลงนามต่อจากฉบับลงนาม ใช้ต้นฉบับเดิม
$rootId = ($src['kind'] ?? 'original') === 'signed' && $src['parent_file_id'] ? (int)$src['parent_file_id'] : (int)$src['id'];
$rq = $db->prepare("SELECT filename FROM case_files WHERE id = ?");
$rq->execute([$rootId]);
$rootName = (string)($rq->fetchColumn() ?: $src['filename']);
$vq = $db->prepare("SELECT COUNT(*) FROM case_files WHERE parent_file_id = ? AND kind = 'signed'");
$vq->execute([$rootId]);
$ver  = (int)$vq->fetchColumn() + 1;
$base = preg_replace('/\.[A-Za-z0-9]{1,5}$/', '', $rootName);
$filename = mb_substr($base, 0, 240) . " (ลงนาม {$ver})." . $outExt;

$meta = [
    'source_file_id' => (int)$src['id'], 'source_sha256' => $srcHash, 'signature_label' => $sigLabel,
    'page' => isset($metaIn['page']) ? (int)$metaIn['page'] : null,
    'box'  => is_array($metaIn['box'] ?? null) ? array_map('floatval', array_slice($metaIn['box'], 0, 4)) : null,
    'signer_name' => mb_substr((string)($metaIn['name'] ?? ''), 0, 200),
    'signer_position' => mb_substr((string)($metaIn['position'] ?? ''), 0, 200),
    'version' => $ver,
];

$db->prepare("INSERT INTO case_files (case_id, filename, stored_name, size_label, cls, kind, parent_file_id, source_file_id,
              signed_by, signed_at, sign_note, sha256, stamp_meta) VALUES (?,?,?,?,?, 'signed', ?,?,?, NOW(), ?,?,?)")
   ->execute([$caseId, $filename, $storedName, $sizeLabel, $src['cls'] ?: 'public', $rootId, (int)$src['id'],
              $uid, $note !== '' ? $note : null, $newHash, json_encode($meta, JSON_UNESCAPED_UNICODE)]);
$newId = (int)$db->lastInsertId();

// ไทม์ไลน์
$thM = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')];
try {
    $ord = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id = ?');
    $ord->execute([$caseId]);
    $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order, started_at)
                  VALUES (?, 'ลงนามเอกสาร', ?, ?, ?, 'done', 'stamp', ?, NOW())")
       ->execute([$caseId, $me['display_name'], date('j') . " {$thM} " . (date('Y') + 543),
                  "ไฟล์: {$rootName} → {$filename}" . ($note !== '' ? "\nข้อสั่งการ: {$note}" : ''), $ord->fetchColumn()]);
} catch (Throwable) {}

audit('file_sign', $caseId, "file={$src['id']} → {$newId} sha256={$newHash}");
json_out(['ok' => true, 'id' => $newId, 'filename' => $filename, 'sha256' => $newHash], 201);
