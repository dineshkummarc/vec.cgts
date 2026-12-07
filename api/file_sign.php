<?php
/* ============================================================
   api/file_sign.php — ลงนามด้วยลายเซ็นพร้อมข้อสั่งการ ในไฟล์ PDF / รูปภาพ (ฟีเจอร์ทดลอง — ไม่บังคับในขั้นตอนงาน)

   POST multipart:
     file_id       — ไฟล์ที่นำมาลงนาม (ต้นฉบับ หรือฉบับลงนามก่อนหน้า เพื่อลงนามto )
     signature_id  — ลายเซ็นของผู้ลงนามที่ใช้ (ต้องเป็นของผู้ใช้เอง)
     password      — ยืนยันpasswordทุกครั้งที่ลงนาม
     note          — ข้อสั่งการ (อาจว่างได้)
     meta          — JSON ตำแหน่ง/ขนาดกล่องลงนาม (บันทึกเพื่อตรวจสอบย้อนหลัง)
     file          — ไฟล์ที่ประทับกล่องลงนามแล้ว (ประกอบในเบราว์เซอร์ด้วย pdf-lib / canvas)
     verify_code   — (ระยะ 2) รหัสตรวจสอบ 16 ตัวที่ฝังใน QR ของกล่องลงนาม → verify.php?c=
     request_step  — (ระยะ 2) ลงนามตามคำขอลงนาม: id ของขั้น (sign_request_steps) ที่ถึงลำดับผู้ใช้
     digital       — (ระยะ 3) personal | org : เติมลายเซ็นดิจิทัล PAdES ในช่องที่เบราว์เซอร์สำรองไว้ (เฉพาะ PDF)
     cert_password — (ระยะ 3) passwordของใบรับรองส่วนตัว (.p12) — ใช้ครั้งเดียว ไม่จัดเก็บ

   ไฟล์ต้นฉบับไม่ถูกแก้ไขหรือเขียนทับเด็ดขาด — ทุกการลงนามสร้าง "ฉบับลงนาม" ใหม่ใน case_files
   (kind='signed', parent_file_id = ต้นฉบับ, source_file_id = ไฟล์ที่นำมาลงนาม) พร้อม SHA-256 ของทั้งสองไฟล์
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_sign.php';
require_once __DIR__ . '/_dsig.php';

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
$stepId = (int)($_POST['request_step'] ?? 0);
$digital = (string)($_POST['digital'] ?? '');
if ($digital !== '' && !in_array($digital, ['personal', 'org'], true)) err('รูปแบบลายเซ็นดิจิทัลไม่ถูกต้อง', 422);
$vcode  = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['verify_code'] ?? '')));
$phase2 = sign_phase2_ready($db);
if (!$fileId) err('ต้องระบุไฟล์ที่ลงนาม', 422);
if (mb_strlen($note) > 2000) err('ข้อสั่งการยาวเกิน 2,000 ตัวอักษร', 422);

/* ── ไฟล์ต้นทาง + สิทธิ์เข้าถึงsubject ── */
$q = $db->prepare("SELECT f.*, c.assignee_id, c.subject FROM case_files f JOIN cases c ON c.id = f.case_id WHERE f.id = ?");
$q->execute([$fileId]);
$src = $q->fetch();
if (!$src) err('ไม่พบไฟล์', 404);
$caseId = $src['case_id'];

/* ── ลงนามตามคำขอ: ต้องเป็นขั้นที่ถึงลำดับของผู้ใช้ และลงนามบนฉบับล่าสุดของคำขอ ── */
$step = null;
if ($stepId) {
    if (!$phase2) err('ระบบยังไม่รองรับคำขอลงนาม (รอปรับโครงสร้างฐานข้อมูล — โหลดหน้าระบบใหม่)', 409);
    $st = $db->prepare("SELECT s.*, r.current_file_id, r.status AS req_status, r.case_id AS req_case
                          FROM sign_request_steps s JOIN sign_requests r ON r.id = s.request_id WHERE s.id = ?");
    $st->execute([$stepId]);
    $step = $st->fetch();
    if (!$step || (int)$step['user_id'] !== $uid) err('ไม่พบคำขอลงนามของท่าน', 404);
    if ($step['req_status'] !== 'pending' || $step['status'] !== 'pending') err('คำขอลงนามนี้ไม่อยู่ในลำดับรอลงนามของท่านแล้ว', 409);
    if ((int)$step['current_file_id'] !== $fileId) err('มีผู้ลงนามในฉบับใหม่กว่าแล้ว — กรุณาเปิดคำขอลงนามใหม่อีกครั้ง', 409);
}
// ผู้ที่ถูกขอให้ลงนามลงนามได้แม้ไม่ใช่ผู้รับผิดชอบsubject — นอกนั้นนิติกร/เจ้าหน้าที่ลงนามได้เฉพาะsubjectของตน
if (!$step && !sign_can_access_case($db, $auth, $caseId)) err('ไม่มีสิทธิ์ลงนามในไฟล์ของsubjectนี้', 403);

if ($vcode !== '') {
    if (!$phase2) $vcode = '';
    elseif (!preg_match('/^[A-Z2-9]{16}$/', $vcode)) err('รหัสตรวจสอบไม่ถูกต้อง', 422);
    else {
        $vc = $db->prepare("SELECT 1 FROM case_files WHERE verify_code = ?");
        $vc->execute([$vcode]);
        if ($vc->fetchColumn()) err('รหัสตรวจสอบซ้ำ — กรุณาลงนามอีกครั้ง', 409);
    }
}

$srcExt = strtolower(pathinfo((string)$src['stored_name'], PATHINFO_EXTENSION));
if (!in_array($srcExt, ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'], true)) err('ลงนามได้เฉพาะไฟล์ PDF หรือรูปภาพ', 422);

/* ── ยืนยันตัวตน ── */
if ($pass === '') err('กรุณายืนยันpasswordเพื่อลงนาม', 422);
$pw = $db->prepare("SELECT password_hash, display_name FROM users WHERE id = ? AND active = 1");
$pw->execute([$uid]);
$me = $pw->fetch();
if (!$me || !password_verify($pass, $me['password_hash'])) {
    audit('file_sign_denied', $caseId, "file={$fileId} passwordไม่ถูกต้อง");
    err('passwordไม่ถูกต้อง', 403);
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
    if ($digital !== '') err('ลายเซ็นดิจิทัลใช้ได้เฉพาะไฟล์ PDF', 422);
    $info = @getimagesize($tmp);
    $outExt = match ($info['mime'] ?? '') { 'image/jpeg' => 'jpg', 'image/png' => 'png', default => null };
    if (!$outExt) err('ไฟล์ที่ลงนามต้องเป็น JPEG หรือ PNG', 422);
}

$uploadDir  = __DIR__ . '/../uploads/';
$storedName = bin2hex(random_bytes(16)) . '.' . $outExt;
$dsigInfo = null;
if ($digital !== '') {
    // ลายเซ็นดิจิทัล PAdES — ลงนามที่เซิร์ฟเวอร์ (กุญแจส่วนตัวไม่ออกจากเซิร์ฟเวอร์) แล้วจึงบันทึกไฟล์
    try {
        [$signedPdf, $dsigInfo] = dsig_sign_pdf($db, $auth, $digital, (string)($_POST['cert_password'] ?? ''), (string)file_get_contents($tmp));
    } catch (RuntimeException $e) {
        if (str_contains($e->getMessage(), 'passwordใบรับรอง')) audit('file_sign_denied', $caseId, "file={$fileId} passwordใบรับรองไม่ถูกต้อง");
        err($e->getMessage(), 422);
    }
    if (file_put_contents($uploadDir . $storedName, $signedPdf) === false) err('บันทึกไฟล์ล้มเหลว', 500);
    @unlink($tmp);
} elseif (!move_uploaded_file($tmp, $uploadDir . $storedName)) err('บันทึกไฟล์ล้มเหลว', 500);

$srcPath = $uploadDir . basename((string)$src['stored_name']);
$srcHash = is_file($srcPath) ? hash_file('sha256', $srcPath) : null;
$newHash = hash_file('sha256', $uploadDir . $storedName);
$size    = filesize($uploadDir . $storedName);
$sizeLabel = $size >= 1048576 ? round($size / 1048576, 1) . ' MB' : round($size / 1024, 0) . ' KB';

// ต้นฉบับ (root) — ถ้าลงนามto จากฉบับลงนาม ใช้ต้นฉบับเดิม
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
    'request_step' => $step ? (int)$step['id'] : null,
    'digital' => $dsigInfo,
];

if ($phase2) {
    $db->prepare("INSERT INTO case_files (case_id, filename, stored_name, size_label, cls, kind, parent_file_id, source_file_id,
                  signed_by, signed_at, sign_note, sha256, stamp_meta, verify_code) VALUES (?,?,?,?,?, 'signed', ?,?,?, NOW(), ?,?,?,?)")
       ->execute([$caseId, $filename, $storedName, $sizeLabel, $src['cls'] ?: 'public', $rootId, (int)$src['id'],
                  $uid, $note !== '' ? $note : null, $newHash, json_encode($meta, JSON_UNESCAPED_UNICODE), $vcode !== '' ? $vcode : null]);
} else {
    $db->prepare("INSERT INTO case_files (case_id, filename, stored_name, size_label, cls, kind, parent_file_id, source_file_id,
                  signed_by, signed_at, sign_note, sha256, stamp_meta) VALUES (?,?,?,?,?, 'signed', ?,?,?, NOW(), ?,?,?)")
       ->execute([$caseId, $filename, $storedName, $sizeLabel, $src['cls'] ?: 'public', $rootId, (int)$src['id'],
                  $uid, $note !== '' ? $note : null, $newHash, json_encode($meta, JSON_UNESCAPED_UNICODE)]);
}
$newId = (int)$db->lastInsertId();

sign_timeline($db, $caseId, 'ลงนามเอกสาร', $me['display_name'],
    "ไฟล์: {$rootName} → {$filename}" . ($note !== '' ? "\nข้อสั่งการ: {$note}" : '')
    . ($dsigInfo ? "\nลายเซ็นดิจิทัล {$dsigInfo['level']}: {$dsigInfo['subject_cn']}" . ($dsigInfo['mode'] === 'org' ? ' (ตราประทับของหน่วยงาน)' : '') : ''));
if ($step) sign_request_advance($db, $step, $newId, $me['display_name']);

audit('file_sign', $caseId, "file={$src['id']} → {$newId} sha256={$newHash}" . ($step ? " request_step={$step['id']}" : '')
    . ($dsigInfo ? " digital={$dsigInfo['level']} cert={$dsigInfo['serial']}" : ''));
json_out(['ok' => true, 'id' => $newId, 'filename' => $filename, 'sha256' => $newHash], 201);
