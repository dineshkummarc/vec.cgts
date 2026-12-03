<?php
/* ============================================================
   api/signatures.php — ลายเซ็นของผู้ใช้ (ฟีเจอร์ทดลอง: ลงนามในไฟล์แนบ)
   ผู้ใช้จัดการได้เฉพาะลายเซ็นของตนเอง สูงสุด 5 ลายเซ็น
   ภาพถูกแปลงใหม่เป็น PNG (ตัด metadata) แล้วเก็บแบบเข้ารหัส AES-256-GCM (คีย์ใน config/ai_secret.key)

   GET                         → { max, items:[{id,label,is_default,created_at,image}] }  image = data:image/png;base64,...
   POST   { label, image }     → เพิ่ม (image = data URL ของ PNG/JPEG จากการวาดหรืออัปโหลด)
   PATCH  ?id= { label?, is_default? }
   DELETE ?id=
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_ai.php';   // ai_encrypt / ai_decrypt

const SIG_MAX_COUNT = 5;
const SIG_MAX_BYTES = 1500000;       // ภาพต้นทางไม่เกิน ~1.5 MB

$auth   = require_auth();
$uid    = (int)$auth['id'];
$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];

function sig_list(PDO $db, int $uid): array {
    $s = $db->prepare("SELECT id, label, image_enc, is_default, created_at FROM user_signatures WHERE user_id = ? ORDER BY is_default DESC, id");
    $s->execute([$uid]);
    $out = [];
    foreach ($s->fetchAll() as $r) {
        $png = ai_decrypt($r['image_enc']);
        $out[] = ['id' => (int)$r['id'], 'label' => $r['label'], 'is_default' => (bool)$r['is_default'],
                  'created_at' => $r['created_at'], 'image' => $png !== '' ? 'data:image/png;base64,' . base64_encode($png) : null];
    }
    return $out;
}

/** ตรวจและแปลงภาพเป็น PNG พื้นโปร่งใส ขนาดไม่เกิน 1200×600 */
function sig_normalize(string $dataUrl): string {
    if (!preg_match('#^data:image/(png|jpeg|jpg|webp);base64,(.+)$#s', $dataUrl, $m)) err('รูปแบบภาพไม่ถูกต้อง (รองรับ PNG / JPEG / WEBP)', 422);
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) < 100) err('ข้อมูลภาพไม่ถูกต้อง', 422);
    if (strlen($bin) > SIG_MAX_BYTES) err('ภาพลายเซ็นใหญ่เกินไป (ไม่เกิน 1.5 MB)', 422);
    if (!function_exists('imagecreatefromstring')) return $bin;   // ไม่มี GD → เก็บตามเดิม (ตรวจชนิดแล้วด้านบน)
    $im = @imagecreatefromstring($bin);
    if (!$im) err('อ่านไฟล์ภาพไม่ได้', 422);
    $w = imagesx($im); $h = imagesy($im);
    if ($w < 20 || $h < 10) err('ภาพลายเซ็นเล็กเกินไป', 422);
    $scale = min(1, 1200 / $w, 600 / $h);
    $nw = max(1, (int)round($w * $scale)); $nh = max(1, (int)round($h * $scale));
    $out = imagecreatetruecolor($nw, $nh);
    imagealphablending($out, false);
    imagesavealpha($out, true);
    imagefill($out, 0, 0, imagecolorallocatealpha($out, 255, 255, 255, 127));
    imagecopyresampled($out, $im, 0, 0, 0, 0, $nw, $nh, $w, $h);
    ob_start(); imagepng($out, null, 6); $png = (string)ob_get_clean();
    imagedestroy($im); imagedestroy($out);
    return $png;
}

if ($method === 'GET') {
    json_out(['max' => SIG_MAX_COUNT, 'items' => sig_list($db, $uid)]);
}

$body = json_decode(file_get_contents('php://input'), true) ?? [];

if ($method === 'POST') {
    $cnt = $db->prepare("SELECT COUNT(*) FROM user_signatures WHERE user_id = ?");
    $cnt->execute([$uid]);
    $n = (int)$cnt->fetchColumn();
    if ($n >= SIG_MAX_COUNT) err('บันทึกลายเซ็นได้สูงสุด ' . SIG_MAX_COUNT . ' ลายเซ็น — กรุณาลบลายเซ็นเดิมก่อน', 422);
    $label = trim((string)($body['label'] ?? '')) ?: 'ลายเซ็น ' . ($n + 1);
    $label = mb_substr($label, 0, 100);
    $png   = sig_normalize((string)($body['image'] ?? ''));
    $db->prepare("INSERT INTO user_signatures (user_id, label, image_enc, is_default) VALUES (?,?,?,?)")
       ->execute([$uid, $label, ai_encrypt($png), $n === 0 ? 1 : 0]);
    audit('signature_add', 'user:' . $uid, $label);
    json_out(['ok' => true, 'items' => sig_list($db, $uid)], 201);
}

$id = (int)($_GET['id'] ?? 0);
if (!$id) err('ต้องระบุ id', 422);
$own = $db->prepare("SELECT id, label, is_default FROM user_signatures WHERE id = ? AND user_id = ?");
$own->execute([$id, $uid]);
$sig = $own->fetch();
if (!$sig) err('ไม่พบลายเซ็น', 404);

if ($method === 'PATCH') {
    if (isset($body['label'])) {
        $label = mb_substr(trim((string)$body['label']), 0, 100);
        if ($label === '') err('กรุณาระบุชื่อลายเซ็น', 422);
        $db->prepare("UPDATE user_signatures SET label = ? WHERE id = ?")->execute([$label, $id]);
    }
    if (!empty($body['is_default'])) {
        $db->prepare("UPDATE user_signatures SET is_default = (id = ?) WHERE user_id = ?")->execute([$id, $uid]);
    }
    json_out(['ok' => true, 'items' => sig_list($db, $uid)]);
}

if ($method === 'DELETE') {
    $db->prepare("DELETE FROM user_signatures WHERE id = ?")->execute([$id]);
    if ($sig['is_default']) {   // ย้ายค่าเริ่มต้นไปลายเซ็นแรกที่เหลือ
        $db->prepare("UPDATE user_signatures SET is_default = 1 WHERE user_id = ? ORDER BY id LIMIT 1")->execute([$uid]);
    }
    audit('signature_delete', 'user:' . $uid, $sig['label']);
    json_out(['ok' => true, 'items' => sig_list($db, $uid)]);
}

err('Method not allowed', 405);
