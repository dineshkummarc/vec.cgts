<?php
// สร้างโดย install.php เมื่อ 2026-12-07 13:49:02 — ห้ามแก้ไขโดยตรง
date_default_timezone_set('Asia/Bangkok');
define('DB_HOST',    'localhost');
define('DB_PORT',    '3306');
define('DB_NAME',    'vec_cgts');
define('DB_USER',    'root');
define('DB_PASS',    '');
define('DB_CHARSET', 'utf8mb4');

function getDB(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=%s', DB_HOST, DB_PORT, DB_NAME, DB_CHARSET);
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+07:00'",   // เวลาไทย (UTC+7)
        ]);
    }
    return $pdo;
}