<?php
/**
 * auto_migrate.php — รัน migration ที่จำเป็นอัตโนมัติ (ครั้งเดียวต่อเวอร์ชัน)
 *
 * เรียกจาก index.php ทุกครั้งที่โหลดหน้า: ถ้า app_settings.schema_ver ตรงกับ CGTS_SCHEMA_VER
 * จะจบทันที (SELECT เดียว) ไม่งั้นจะรันไฟล์ใน $files ตามลำดับ แล้วบันทึกเวอร์ชันใหม่
 * ไฟล์ทุกไฟล์ต้องรันซ้ำได้ (ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS / UPDATE ... WHERE)
 *
 * เพิ่ม migration ใหม่: ใส่ชื่อไฟล์ใน $files แล้วเปลี่ยน CGTS_SCHEMA_VER
 */

const CGTS_SCHEMA_VER = '2026-12-03a';

function cgts_auto_migrate(PDO $db): void
{
    try {
        $cur = $db->query("SELECT `value` FROM app_settings WHERE `key`='schema_ver'")->fetchColumn();
    } catch (Throwable) {
        return; // ยังไม่มีตาราง app_settings — ให้ installer/migrate.php จัดการ
    }
    if ($cur === CGTS_SCHEMA_VER) return;

    $files = [
        'add_must_change_password.sql', // users.email, users.must_change_password, notifications, group_members ...
        'migrate_rename_office.sql',    // ชื่อหน่วยงาน → สำนักนิติการ + app_settings.office_name
    ];

    $failed = false;

    // คอลัมน์: ตรวจด้วย SHOW COLUMNS เอง (MySQL ไม่รองรับ ADD COLUMN IF NOT EXISTS แบบ MariaDB)
    $columns = [
        ['users', 'email',                "VARCHAR(200) DEFAULT NULL AFTER display_name"],
        ['users', 'must_change_password', "TINYINT(1) NOT NULL DEFAULT 0 AFTER can_manage_users"],
        ['cases', 'origin_case_id',       "VARCHAR(20) DEFAULT NULL AFTER created_by"],
    ];
    foreach ($columns as [$t, $c, $def]) {
        try {
            $has = $db->query("SHOW COLUMNS FROM `{$t}` LIKE " . $db->quote($c))->fetch();
            if (!$has) $db->exec("ALTER TABLE `{$t}` ADD COLUMN `{$c}` {$def}");
        } catch (Throwable $e) {
            $failed = true;
            error_log("[cgts auto_migrate] {$t}.{$c}: " . $e->getMessage());
        }
    }

    foreach ($files as $f) {
        $sql = @file_get_contents(__DIR__ . '/' . $f);
        if ($sql === false) { $failed = true; continue; }
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);                  // ตัดบรรทัด comment
        foreach (preg_split('/;\s*(?:\r?\n|$)/', $sql) as $stmt) {
            if (trim($stmt) === '') continue;
            if (preg_match('/^\s*ALTER\s+TABLE\s+\S+\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS/i', $stmt)) continue; // ทำด้านบนแล้ว
            try {
                $db->exec($stmt);
            } catch (Throwable $e) {
                $failed = true;
                error_log("[cgts auto_migrate] {$f}: " . $e->getMessage());
            }
        }
    }

    // บันทึกเวอร์ชันเฉพาะเมื่อสำเร็จทั้งหมด — ถ้าล้มจะลองใหม่ในการโหลดหน้าครั้งถัดไป
    if (!$failed) {
        try {
            $db->prepare("INSERT INTO app_settings (`key`,`value`) VALUES ('schema_ver', ?) ON DUPLICATE KEY UPDATE `value`=VALUES(`value`)")
               ->execute([CGTS_SCHEMA_VER]);
        } catch (Throwable) {}
    }
}
