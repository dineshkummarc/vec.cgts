<?php
/* ============================================================
   api/_disk.php — วัดการใช้พื้นที่ดิสก์ + บันทึกประวัติรายวัน (disk_usage_log)
   ใช้โดย api/disk.php (แดชบอร์ด) และ api/cron.php (บันทึกวันละครั้งแม้ไม่มีใครเปิดแดชบอร์ด)
   ============================================================ */

/** วัดดิสก์ตอนนี้ แล้วบันทึกลงแถวของวันนี้ (แถวเดียวต่อวัน — ค่าล่าสุดของวัน) */
function cgts_disk_snapshot(PDO $db, bool $refresh = false): ?array
{
    $dir = realpath(__DIR__ . '/../uploads') ?: realpath(__DIR__ . '/..');
    $total = @disk_total_space($dir);
    $free  = @disk_free_space($dir);
    if ($total === false || $free === false) return null;

    /* ── ขนาดโฟลเดอร์ uploads (แคชในโฟลเดอร์ temp ของระบบ 10 นาที) ── */
    $cacheFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'cgts_disk_' . md5($dir) . '.json';
    $cache = is_file($cacheFile) ? json_decode((string)@file_get_contents($cacheFile), true) : null;
    $fresh = is_array($cache) && ($cache['at'] ?? 0) > time() - 600 && !$refresh;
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
        $dbBytes = (int)$db->query('SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
    } catch (Throwable) {}

    $snap = [
        'total'         => (float)$total,
        'free'          => (float)$free,
        'used'          => (float)($total - $free),
        'uploads'       => (float)$cache['bytes'],
        'uploads_files' => (int)$cache['files'],
        'db'            => $dbBytes,
        'drive'         => preg_match('/^[A-Za-z]:/', $dir) ? strtoupper(substr($dir, 0, 2)) : '/',
        'cached_at'     => date('Y-m-d H:i:s', (int)$cache['at']),
    ];

    try {
        $db->prepare('INSERT INTO disk_usage_log (log_date, total_bytes, used_bytes, free_bytes, uploads_bytes, uploads_files, db_bytes)
                      VALUES (?,?,?,?,?,?,?)
                      ON DUPLICATE KEY UPDATE total_bytes=VALUES(total_bytes), used_bytes=VALUES(used_bytes), free_bytes=VALUES(free_bytes),
                        uploads_bytes=VALUES(uploads_bytes), uploads_files=VALUES(uploads_files), db_bytes=VALUES(db_bytes)')
           ->execute([date('Y-m-d'), $snap['total'], $snap['used'], $snap['free'], $snap['uploads'], $snap['uploads_files'], $dbBytes ?? 0]);
    } catch (Throwable) {}   // ตารางยังไม่ถูกสร้าง — ข้ามไป ไม่ให้แดชบอร์ดพัง

    return $snap;
}

/** ประวัติรายวันย้อนหลัง (ค่าเริ่มต้น 5 ปี) เรียงจากเก่าไปใหม่ */
function cgts_disk_history(PDO $db, int $days = 1830): array
{
    try {
        $s = $db->prepare('SELECT log_date AS d, total_bytes AS t, used_bytes AS u, uploads_bytes AS up, db_bytes AS db
                           FROM disk_usage_log WHERE log_date >= ? ORDER BY log_date');
        $s->execute([date('Y-m-d', strtotime("-{$days} days"))]);
        return array_map(fn($r) => ['d' => $r['d'], 't' => (float)$r['t'], 'u' => (float)$r['u'], 'up' => (float)$r['up'], 'db' => (float)$r['db']], $s->fetchAll(PDO::FETCH_ASSOC));
    } catch (Throwable) { return []; }
}
