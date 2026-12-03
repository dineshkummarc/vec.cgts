<?php
require_once __DIR__ . '/_common.php';

$auth   = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

// ทุก role ขอดู next_case_id ได้ (สำหรับ preview ในฟอร์มนำเข้า)
if ($method === 'GET' && isset($_GET['next_case_id'])) {
    try {
        $pfx     = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_prefix'")->fetchColumn();
        $nextSeq = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_next_seq'")->fetchColumn();
    } catch (Throwable) { $pfx = null; $nextSeq = null; }
    $pfx    = preg_replace('/[^A-Za-z0-9ก-๙]/', '', $pfx ?: 'CMP');
    $year   = date('Y') + 543;
    $prefix = "{$pfx}-{$year}-";
    if ($nextSeq !== null && $nextSeq !== false && (int)$nextSeq > 0) {
        $seq = (int)$nextSeq;
    } else {
        $last = $db->prepare("SELECT id FROM cases WHERE id LIKE ? AND LENGTH(id) = ? ORDER BY id DESC LIMIT 1");
        $last->execute([$prefix . '%', strlen($prefix) + 4]);
        $last = $last->fetchColumn();
        $seq  = $last ? ((int)substr($last, strlen($prefix), 4) + 1) : 1;
    }
    json_out(['next_case_id' => $prefix . str_pad($seq, 4, '0', STR_PAD_LEFT)]);
}

if ($auth['role'] !== 'admin') err('Forbidden', 403);

if ($method === 'GET') {
    $rows = $db->query("SELECT `key`, `value` FROM app_settings ORDER BY `key`")->fetchAll();
    $out = [];
    foreach ($rows as $r) $out[$r['key']] = $r['value'];
    $out['upload_limits'] = upload_limits_info($db);
    json_out($out);
}

if ($method === 'PATCH') {
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    $allowed = ['case_id_prefix', 'case_id_next_seq', 'office_name', 'max_sessions', 'max_upload_mb'];

    if (array_key_exists('max_upload_mb', $b)) {
        $n = (int)$b['max_upload_mb'];
        if ($n < 1 || $n > UPLOAD_MAX_MB) err('ขนาดไฟล์สูงสุดต้องอยู่ระหว่าง 1–' . UPLOAD_MAX_MB . ' MB');
        $b['max_upload_mb'] = (string)$n;
    }

    if (array_key_exists('max_sessions', $b)) {
        $n = (int)$b['max_sessions'];
        if ($n < 1 || $n > SEC_MAX_SESSIONS_CAP) err('จำนวนอุปกรณ์สูงสุดต้องอยู่ระหว่าง 1–' . SEC_MAX_SESSIONS_CAP);
        $b['max_sessions'] = (string)$n;
    }

    // เปลี่ยนชื่อหน่วยงาน → แทนชื่อเดิมในชื่อบทบาท / ชื่อบัญชี / หมายเหตุขั้นตอน SLA ด้วย
    if (array_key_exists('office_name', $b)) {
        $newName = trim((string)$b['office_name']);
        if ($newName === '') err('กรุณาระบุชื่อหน่วยงาน');
        if (mb_strlen($newName) > 100) err('ชื่อหน่วยงานยาวเกิน 100 ตัวอักษร');
        $b['office_name'] = $newName;
        $oldName = $db->query("SELECT `value` FROM app_settings WHERE `key`='office_name'")->fetchColumn() ?: 'สำนักนิติการ';
        if ($oldName !== $newName) {
            foreach ([['role_labels','label'], ['users','display_name'], ['sla_steps','note'], ['sla_steps','label']] as [$t, $c]) {
                try {
                    $db->prepare("UPDATE `$t` SET `$c` = REPLACE(`$c`, ?, ?) WHERE `$c` LIKE ?")
                       ->execute([$oldName, $newName, '%' . $oldName . '%']);
                } catch (Throwable) {}
            }
        }
    }

    foreach ($allowed as $k) {
        if (!array_key_exists($k, $b)) continue;
        $v = trim($b[$k] ?? '');
        $db->prepare("INSERT INTO app_settings (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value`=VALUES(`value`)")
           ->execute([$k, $v ?: null]);
    }
    // ลดจำนวนอุปกรณ์สูงสุด → ระงับเซสชันส่วนเกินของทุกคนทันที
    if (array_key_exists('max_sessions', $b)) {
        try {
            $uids = $db->query('SELECT DISTINCT user_id FROM user_sessions WHERE revoked_at IS NULL')->fetchAll(PDO::FETCH_COLUMN);
            foreach ($uids as $uid) sec_session_enforce_limit($db, (int)$uid, (int)$uid === (int)$auth['id'] ? (int)sec_session_current_id() : 0);
        } catch (Throwable) {}
    }
    audit('update_settings', null, json_encode(array_intersect_key($b, array_flip($allowed))));
    $rows = $db->query("SELECT `key`, `value` FROM app_settings ORDER BY `key`")->fetchAll();
    $out = [];
    foreach ($rows as $r) $out[$r['key']] = $r['value'];
    $out['upload_limits'] = upload_limits_info($db);
    json_out($out);
}

err('Method not allowed', 405);
