<?php
/**
 * auto_migrate.php — จัดการโครงสร้างฐานข้อมูลให้ตรงกับ db/schema.sql
 *
 * 1) cgts_schema_diff()   เทียบ schema.sql กับฐานข้อมูลจริง → ตาราง/คอลัมน์ที่ขาด
 * 2) cgts_schema_apply()  สร้างตารางที่ขาด + เพิ่มคอลัมน์ที่ขาด + รัน data migration ใน $CGTS_DATA_MIGRATIONS
 *                          (เพิ่มอย่างเดียว — ไม่ลบ/ไม่แก้ชนิดคอลัมน์เดิม)
 * 3) cgts_auto_migrate()  เรียกจาก index.php ทุกครั้งที่โหลดหน้า: ถ้า app_settings.schema_ver ตรงกับ
 *                          CGTS_SCHEMA_VER จะจบทันที (SELECT เดียว) ไม่งั้นรัน cgts_schema_apply()
 *
 * เพิ่มคอลัมน์/ตารางใหม่: แก้ db/schema.sql แล้วเปลี่ยน CGTS_SCHEMA_VER — ไม่ต้องเขียน ALTER เอง
 * ย้าย/แปลงข้อมูล: เขียนไฟล์ .sql ที่รันซ้ำได้ ใส่ใน $CGTS_DATA_MIGRATIONS แล้วเปลี่ยน CGTS_SCHEMA_VER
 */

const CGTS_SCHEMA_VER = '2026-12-04a'; // a: ลงนามไฟล์ (ทดลอง) — case_files ฉบับลงนาม + user_signatures

const CGTS_DATA_MIGRATIONS = [
    'add_must_change_password.sql', // users.email, must_change_password, group_members, notifications
    'migrate_rename_office.sql',    // ชื่อหน่วยงาน → สำนักนิติการ + app_settings.office_name
    'migrate_seed_groups.sql',      // สร้างกลุ่ม + สมาชิกจาก group_name (ครั้งเดียว)
    'migrate_dedupe_lookups.sql',   // ลบรายการอ้างอิงที่ซ้ำ
    'migrate_tz_utc_shift.sql',     // เวลาที่บันทึกเป็น UTC ก่อนตั้ง time zone +07:00 (ครั้งเดียว)
    'add_dir_legal_groups.sql',     // บทบาท ผอ.กลุ่ม dir_legal2 / dir_legal3
    'migrate_group_receipts_test.sql', // unique key เลขรับกลุ่มรวม is_test (สำนวนทดสอบ)
];

/** แยก CREATE TABLE ใน schema.sql → [ table => ['columns' => [name => definition], 'create' => sql] ] ตามลำดับไฟล์ */
function cgts_schema_parse(?string $path = null): array
{
    $sql = (string)@file_get_contents($path ?? __DIR__ . '/schema.sql');
    $sql = preg_replace('/--[^\r\n]*/', '', $sql);                           // ตัด comment
    $out = [];
    if (!preg_match_all('/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\((.*?)\)\s*ENGINE[^;]*;/is', $sql, $m, PREG_SET_ORDER)) {
        return $out;
    }
    foreach ($m as [$create, $table, $body]) {
        $cols = [];
        foreach (cgts_split_top_level($body) as $part) {
            $part = trim(preg_replace('/\s+/', ' ', $part));
            if ($part === '') continue;
            if (preg_match('/^(PRIMARY|KEY|UNIQUE|CONSTRAINT|INDEX|FOREIGN|FULLTEXT|SPATIAL|CHECK)\b/i', $part)) continue;
            if (!preg_match('/^`?(\w+)`?\s+(.+)$/s', $part, $cm)) continue;
            $cols[$cm[1]] = $cm[2];
        }
        $out[$table] = ['columns' => $cols, 'create' => rtrim(trim($create), ';')];
    }
    return $out;
}

/** แยกด้วย comma ที่ไม่อยู่ในวงเล็บหรือเครื่องหมายคำพูด */
function cgts_split_top_level(string $s): array
{
    $parts = []; $buf = ''; $depth = 0; $q = null;
    $len = strlen($s);
    for ($i = 0; $i < $len; $i++) {
        $ch = $s[$i];
        if ($q !== null) {
            $buf .= $ch;
            if ($ch === $q && ($i + 1 >= $len || $s[$i + 1] !== $q)) $q = null;
            elseif ($ch === $q) { $buf .= $s[++$i]; }
            continue;
        }
        if ($ch === "'" || $ch === '"' || $ch === '`') { $q = $ch; $buf .= $ch; continue; }
        if ($ch === '(') $depth++;
        if ($ch === ')') $depth--;
        if ($ch === ',' && $depth === 0) { $parts[] = $buf; $buf = ''; continue; }
        $buf .= $ch;
    }
    if (trim($buf) !== '') $parts[] = $buf;
    return $parts;
}

/** เทียบกับฐานข้อมูลจริง */
function cgts_schema_diff(PDO $db): array
{
    $schema = cgts_schema_parse();
    $dbName = $db->query('SELECT DATABASE()')->fetchColumn();
    $st = $db->prepare('SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION');
    $st->execute([$dbName]);
    $live = [];
    foreach ($st->fetchAll(PDO::FETCH_NUM) as [$t, $c]) $live[strtolower($t)][strtolower($c)] = true;

    $tables = []; $missingTables = 0; $missingCols = 0;
    foreach ($schema as $t => $def) {
        $exists = isset($live[strtolower($t)]);
        $miss = [];
        if ($exists) {
            foreach ($def['columns'] as $c => $cdef) {
                if (!isset($live[strtolower($t)][strtolower($c)])) $miss[] = $c;
            }
        }
        if (!$exists) $missingTables++;
        $missingCols += count($miss);
        $tables[] = ['name' => $t, 'exists' => $exists, 'columns' => count($def['columns']), 'missing_columns' => $miss];
    }
    $extra = array_values(array_diff(array_keys($live), array_map('strtolower', array_keys($schema))));
    return [
        'tables'         => $tables,
        'missing_tables' => $missingTables,
        'missing_columns'=> $missingCols,
        'extra_tables'   => $extra,       // ตารางที่มีในฐานข้อมูลแต่ไม่มีใน schema.sql (แสดงเฉย ๆ ไม่แตะ)
        'up_to_date'     => $missingTables === 0 && $missingCols === 0,
    ];
}

/** ปรับโครงสร้างให้ครบ — คืน log [{ok, msg}] */
function cgts_schema_apply(PDO $db): array
{
    $log = []; $failed = false;
    $schema = cgts_schema_parse();
    if (!$schema) return [['ok' => false, 'msg' => 'อ่าน db/schema.sql ไม่ได้']];
    $diff = cgts_schema_diff($db);

    foreach ($diff['tables'] as $t) {
        $name = $t['name'];
        if (!$t['exists']) {
            try {
                $db->exec($schema[$name]['create']);
                $log[] = ['ok' => true, 'msg' => "สร้างตาราง {$name}"];
            } catch (Throwable $e) {
                $failed = true; $log[] = ['ok' => false, 'msg' => "สร้างตาราง {$name} ไม่สำเร็จ: " . $e->getMessage()];
            }
            continue;
        }
        if (!$t['missing_columns']) continue;
        $order = array_keys($schema[$name]['columns']);
        foreach ($t['missing_columns'] as $col) {
            // วางต่อจากคอลัมน์ก่อนหน้าใน schema.sql ที่มีอยู่จริง
            $after = '';
            $idx = array_search($col, $order, true);
            $existing = array_flip(array_map('strtolower', array_column($db->query("SHOW COLUMNS FROM `{$name}`")->fetchAll(), 'Field')));
            for ($i = $idx - 1; $i >= 0; $i--) {
                if (isset($existing[strtolower($order[$i])])) { $after = " AFTER `{$order[$i]}`"; break; }
            }
            $def = preg_replace('/\s+UNIQUE(\s+KEY)?\s*$/i', '', $schema[$name]['columns'][$col]); // UNIQUE inline อาจชนข้อมูลเดิม
            try {
                $db->exec("ALTER TABLE `{$name}` ADD COLUMN `{$col}` {$def}{$after}");
                $log[] = ['ok' => true, 'msg' => "เพิ่มคอลัมน์ {$name}.{$col}"];
            } catch (Throwable $e) {
                $failed = true; $log[] = ['ok' => false, 'msg' => "เพิ่มคอลัมน์ {$name}.{$col} ไม่สำเร็จ: " . $e->getMessage()];
            }
        }
    }

    foreach (CGTS_DATA_MIGRATIONS as $f) {
        $sql = @file_get_contents(__DIR__ . '/' . $f);
        if ($sql === false) { $failed = true; $log[] = ['ok' => false, 'msg' => "ไม่พบไฟล์ {$f}"]; continue; }
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);
        $n = 0; $fileOk = true;
        foreach (preg_split('/;\s*(?:\r?\n|$)/', $sql) as $stmt) {
            if (trim($stmt) === '') continue;
            // โครงสร้าง (ALTER ADD COLUMN / CREATE TABLE) จัดการจาก schema.sql ด้านบนแล้ว
            if (preg_match('/^\s*(ALTER\s+TABLE\s+\S+\s+ADD\s+COLUMN|CREATE\s+TABLE)/i', $stmt)) continue;
            try { $db->exec($stmt); $n++; }
            catch (Throwable $e) {
                $failed = true; $fileOk = false;
                $log[] = ['ok' => false, 'msg' => "{$f}: " . $e->getMessage()];
            }
        }
        if ($fileOk) $log[] = ['ok' => true, 'msg' => "รัน {$f} ({$n} คำสั่ง)"];
    }

    if (!$failed) {
        try {
            $db->prepare("INSERT INTO app_settings (`key`,`value`) VALUES ('schema_ver', ?) ON DUPLICATE KEY UPDATE `value`=VALUES(`value`)")
               ->execute([CGTS_SCHEMA_VER]);
            $log[] = ['ok' => true, 'msg' => 'บันทึกเวอร์ชันโครงสร้าง ' . CGTS_SCHEMA_VER];
        } catch (Throwable $e) {
            $log[] = ['ok' => false, 'msg' => 'บันทึกเวอร์ชันไม่สำเร็จ: ' . $e->getMessage()];
        }
    }
    return $log;
}

function cgts_schema_db_version(PDO $db): ?string
{
    try {
        $v = $db->query("SELECT `value` FROM app_settings WHERE `key`='schema_ver'")->fetchColumn();
        return $v === false ? null : $v;
    } catch (Throwable) { return null; }
}

/** เรียกทุกครั้งที่โหลดหน้า — ทำงานจริงเฉพาะเมื่อเวอร์ชันไม่ตรง */
function cgts_auto_migrate(PDO $db): void
{
    try {
        $cur = $db->query("SELECT `value` FROM app_settings WHERE `key`='schema_ver'")->fetchColumn();
    } catch (Throwable) {
        return; // ยังไม่มีตาราง app_settings — ให้ installer จัดการ
    }
    if ($cur === CGTS_SCHEMA_VER) return;
    foreach (cgts_schema_apply($db) as $l) {
        if (!$l['ok']) error_log('[cgts auto_migrate] ' . $l['msg']);
    }
}
