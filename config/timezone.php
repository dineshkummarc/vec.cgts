<?php
/**
 * config/timezone.php — เขตเวลาของระบบ: Asia/Bangkok (UTC+7) ทั้ง PHP และฐานข้อมูล
 *
 * - PHP: date(), DateTime ใช้ Asia/Bangkok
 * - MariaDB: ตั้ง time_zone ของ session เป็น +07:00 → NOW(), CURDATE(), CURRENT_TIMESTAMP
 *   และการแสดงผลคอลัมน์ TIMESTAMP เป็นเวลาไทย ไม่ขึ้นกับเขตเวลาของเซิร์ฟเวอร์ฐานข้อมูล
 *   (ใช้ offset แทนชื่อโซน เพราะเซิร์ฟเวอร์อาจไม่ได้โหลดตาราง time zone — ประเทศไทยไม่มี DST)
 *
 * เรียก cgts_db_tz() หลัง require config/db.php ทุกจุดเข้า (index.php, api/_common.php, cron ฯลฯ)
 * config/db.php ที่ install.php สร้างใหม่ตั้งค่านี้ใน getDB() อยู่แล้ว — ฟังก์ชันนี้ครอบคลุมเครื่องที่ติดตั้งไว้ก่อน
 */
const CGTS_TZ    = 'Asia/Bangkok';
const CGTS_DB_TZ = '+07:00';

date_default_timezone_set(CGTS_TZ);

function cgts_db_tz(?PDO $db = null): void {
    static $done = [];
    try {
        $db = $db ?? getDB();
        $id = spl_object_id($db);
        if (isset($done[$id])) return;
        $db->exec("SET time_zone = '" . CGTS_DB_TZ . "'");
        $done[$id] = true;
    } catch (Throwable $e) {
        error_log('[cgts] set time_zone failed: ' . $e->getMessage());
    }
}
