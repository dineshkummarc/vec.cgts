<?php
/**
 * api/schema.php — ตรวจสอบ / ปรับโครงสร้างฐานข้อมูลให้ตรงกับ db/schema.sql (admin เท่านั้น)
 *   GET               → สถานะ: เวอร์ชัน, ตาราง/คอลัมน์ที่ขาด
 *   POST ?action=apply → สร้างตาราง/เพิ่มคอลัมน์ที่ขาด + รัน data migration แล้วคืน log
 */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/../db/auto_migrate.php';

$auth = require_auth();
if ($auth['role'] !== 'admin') err('Forbidden', 403);

$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];

function schema_status(PDO $db): array
{
    $diff = cgts_schema_diff($db);
    $dbVer = cgts_schema_db_version($db);
    return $diff + [
        'code_version'   => CGTS_SCHEMA_VER,
        'db_version'     => $dbVer,
        'version_match'  => $dbVer === CGTS_SCHEMA_VER,
        'server_version' => (string)$db->query('SELECT VERSION()')->fetchColumn(),
        'database'       => (string)$db->query('SELECT DATABASE()')->fetchColumn(),
        'data_migrations'=> CGTS_DATA_MIGRATIONS,
    ];
}

if ($method === 'GET') {
    json_out(schema_status($db));
}

if ($method === 'POST' && ($_GET['action'] ?? '') === 'apply') {
    $log = cgts_schema_apply($db);
    $ok  = count(array_filter($log, fn($l) => !$l['ok'])) === 0;
    audit('schema_apply', null, mb_substr(($ok ? 'สำเร็จ' : 'มีข้อผิดพลาด') . ' — ' . implode('; ', array_column($log, 'msg')), 0, 500));
    json_out(['ok' => $ok, 'log' => $log, 'status' => schema_status($db)]);
}

err('Method not allowed', 405);
