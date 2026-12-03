<?php
/* ============================================================
   api/disk.php — การใช้พื้นที่ดิสก์ของเซิร์ฟเวอร์ (แสดงใน Dashboard)
   GET → { total, free, used, uploads, uploads_files, db, drive, cached_at, history:[{d,t,u,up,db}] }
   - total/free/used : ไดรฟ์ที่เก็บไฟล์แนบ (uploads/)
   - uploads         : ขนาดไฟล์แนบของระบบ (คำนวณแล้วแคช 10 นาที — ?refresh=1 คำนวณใหม่)
   - db              : ขนาดฐานข้อมูล (ข้อมูล + ดัชนี)
   - history         : ค่ารายวันจาก disk_usage_log (บันทึกทุกครั้งที่เรียก + cron วันละครั้ง)
   เฉพาะผู้ดูแลระบบ
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_disk.php';

$actor = require_auth();
if ($actor['role'] !== 'admin') err('เฉพาะผู้ดูแลระบบ', 403);
if ($_SERVER['REQUEST_METHOD'] !== 'GET') err('Method not allowed', 405);
session_write_close();

$db   = getDB();
$snap = cgts_disk_snapshot($db, !empty($_GET['refresh']));
if (!$snap) err('อ่านข้อมูลพื้นที่ดิสก์ไม่ได้', 500);
$snap['history'] = cgts_disk_history($db);
json_out($snap);
