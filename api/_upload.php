<?php
/**
 * api/_upload.php — ขนาดไฟล์อัปโหลดสูงสุด (ไม่มี output)
 *
 * Admin ตั้งได้ที่ "ตั้งค่าระบบ" → app_settings.max_upload_mb (ค่าเริ่มต้น 20 MB)
 * ใช้กับไฟล์แนบsubject/เอกสาร: upload.php, upload_event.php, upload_tmp.php, public_upload.php
 * ค่าที่มีผลจริงต้องไม่เกินที่ PHP อนุญาต (upload_max_filesize / post_max_size)
 * โหลดจาก _common.php และ index.php
 */

const UPLOAD_DEFAULT_MB = 20;
const UPLOAD_MAX_MB     = 500;

/** แปลงค่าใน php.ini เช่น "8M", "2G" → ไบต์ (0 = ไม่จำกัด) */
function upload_ini_bytes(string $v): int
{
    $v = trim($v);
    if ($v === '') return 0;
    $n = (float)$v;
    switch (strtolower(substr($v, -1))) {
        case 'g': $n *= 1024;
        case 'm': $n *= 1024;
        case 'k': $n *= 1024;
    }
    return (int)$n;
}

/** ขนาดสูงสุดที่เซิร์ฟเวอร์ (PHP) รับได้to ไฟล์ — 0 = ไม่จำกัด */
function upload_server_cap(): int
{
    $caps = array_filter([upload_ini_bytes((string)ini_get('upload_max_filesize')), upload_ini_bytes((string)ini_get('post_max_size'))]);
    return $caps ? min($caps) : 0;
}

/** ค่าที่ Admin ตั้งไว้ (MB) */
function upload_setting_mb(?PDO $db = null): int
{
    try {
        $db = $db ?? getDB();
        $v  = $db->query("SELECT `value` FROM app_settings WHERE `key` = 'max_upload_mb'")->fetchColumn();
    } catch (Throwable) { $v = false; }
    $n = ($v === false || $v === null || $v === '') ? UPLOAD_DEFAULT_MB : (int)$v;
    return max(1, min(UPLOAD_MAX_MB, $n));
}

/** ขนาดที่มีผลจริง (ไบต์) = min(ค่าที่ตั้ง, ที่ PHP รับได้) */
function upload_limit_bytes(?PDO $db = null): int
{
    $set = upload_setting_mb($db) * 1048576;
    $cap = upload_server_cap();
    return $cap > 0 ? min($set, $cap) : $set;
}

/**
 * ชื่อไฟล์ต้นฉบับแบบปลอดภัยto ภาษาไทย — basename() ของ PHP ขึ้นกับ locale
 * (บนเซิร์ฟเวอร์ locale C อาจตัดอักษรไทยทิ้งจนเหลือชื่อว่าง/".pdf")
 */
function upload_orig_name(string $name): string
{
    $n = preg_replace('#^.*[\\\\/]#u', '', $name) ?? $name;
    $n = trim(str_replace(["\0", "\r", "\n"], '', $n));
    if (!preg_match('//u', $n)) $n = mb_convert_encoding($n, 'UTF-8', 'UTF-8, TIS-620, Windows-874');
    return mb_substr($n !== '' ? $n : 'document', 0, 255);
}

function upload_size_label(int $bytes): string
{
    if ($bytes >= 1048576) return rtrim(rtrim(number_format($bytes / 1048576, 1, '.', ''), '0'), '.') . ' MB';
    return max(1, (int)round($bytes / 1024)) . ' KB';
}

/** ข้อมูลสำหรับหน้าเว็บ / หน้าตั้งค่า */
function upload_limits_info(?PDO $db = null): array
{
    $eff = upload_limit_bytes($db);
    $cap = upload_server_cap();
    return [
        'setting_mb'      => upload_setting_mb($db),
        'effective_bytes' => $eff,
        'effective_label' => upload_size_label($eff),
        'server_cap_bytes'=> $cap,
        'server_cap_label'=> $cap > 0 ? upload_size_label($cap) : 'ไม่จำกัด',
    ];
}

/**
 * ดึงไฟล์จาก $_FILES[$field] และตรวจขนาด — ส่ง error JSON และจบการทำงานถ้าไม่ผ่าน
 * กรณีไฟล์ใหญ่เกิน post_max_size PHP จะทิ้ง $_FILES ทั้งหมด จึงตรวจ CONTENT_LENGTH ด้วย
 */
function upload_take(string $field = 'file', ?PDO $db = null): array
{
    $limit = upload_limit_bytes($db);
    $tooBig = 'ไฟล์ขนาดใหญ่เกิน ' . upload_size_label($limit);
    if (empty($_FILES[$field])) {
        $post = upload_ini_bytes((string)ini_get('post_max_size'));
        if ($post > 0 && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $post) err($tooBig, 413);
        err('ไม่พบไฟล์');
    }
    $file = $_FILES[$field];
    $code = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($code === UPLOAD_ERR_INI_SIZE || $code === UPLOAD_ERR_FORM_SIZE) err($tooBig, 413);
    if ($code !== UPLOAD_ERR_OK) err('อัปโหลดไฟล์ล้มเหลว (error code: ' . $code . ')');
    if ((int)$file['size'] > $limit) err($tooBig, 413);
    return $file;
}
