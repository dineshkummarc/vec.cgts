<?php
/* ============================================================
   api/disk.php — การใช้พื้นที่ดิสก์ของเซิร์ฟเวอร์ (แสดงใน Dashboard)
   GET → { total, free, used, uploads, uploads_files, db, path, cached_at }
   - total/free/used : ไดรฟ์ที่เก็บไฟล์แนบ (uploads/)
   - uploads         : ขนาดไฟล์แนบของระบบ (คำนวณแล้วแคช 10 นาที — ?refresh=1 คำนวณใหม่)
   - db              : ขนาดฐานข้อมูล (ข้อมูล + ดัชนี)
   เฉพาะผู้ดูแลระบบ
   ============================================================ */
require_once __DIR__ . '/_common.php';

$actor = require_auth();
if ($actor['role'] !== 'admin') err('เฉพาะผู้ดูแลระบบ', 403);
if ($_SERVER['REQUEST_METHOD'] !== 'GET') err('Method not allowed', 405);
session_write_close();

$dir = realpath(__DIR__ . '/../uploads') ?: realpath(__DIR__ . '/..');

$total = @disk_total_space($dir);
$free  = @disk_free_space($dir);
if ($total === false || $free === false) err('อ่านข้อมูลพื้นที่ดิสก์ไม่ได้', 500);

/* ── ขนาดโฟลเดอร์ uploads (แคชไว้ในโฟลเดอร์ temp ของระบบ) ── */
$cacheFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'cgts_disk_' . md5($dir) . '.json';
$cache = is_file($cacheFile) ? json_decode((string)@file_get_contents($cacheFile), true) : null;
$fresh = is_array($cache) && ($cache['at'] ?? 0) > time() - 600 && empty($_GET['refresh']);
if (!$fresh) {
    $bytes = 0; $files = 0;
    try {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
        foreach ($it as $f) { if ($f->isFile()) { $bytes += $f->getSize(); $files++; } }
    } catch (Throwable) {}
    $cache = ['at' => time(), 'bytes' => $bytes, 'files' => $files];
    @file_put_contents($cacheFile, json_encode($cache));
}

/* ── ขนาดฐานข้อมูล ── */
$dbBytes = null;
try {
    $dbBytes = (int)getDB()->query('SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
} catch (Throwable) {}

json_out([
    'total'         => (float)$total,
    'free'          => (float)$free,
    'used'          => (float)($total - $free),
    'uploads'       => (float)$cache['bytes'],
    'uploads_files' => (int)$cache['files'],
    'db'            => $dbBytes,
    'drive'         => preg_match('/^[A-Za-z]:/', $dir) ? strtoupper(substr($dir, 0, 2)) : '/',
    'cached_at'     => date('Y-m-d H:i:s', (int)$cache['at']),
]);
