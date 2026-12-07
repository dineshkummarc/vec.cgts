<?php
/* ============================================================
   api/sla_steps.php — จัดการ SLA to ขั้นตอน
   GET  — ทุก role ที่ล็อกอินแล้ว
   PATCH ?id= — เฉพาะ admin / dir_legal
   ============================================================ */
require_once __DIR__ . '/_common.php';

$actor  = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();
$id     = (int)($_GET['id'] ?? 0);

// GET ?group=ชื่อกลุ่ม — ขั้นตอน SLA ที่จะใช้กับsubjectของกลุ่มนี้ (common + สายงานของกลุ่ม) ใช้แสดงตอนนำเข้าsubject
if ($method === 'GET' && isset($_GET['group'])) {
    $wt = caseWorkTrack($db, trim((string)$_GET['group']) ?: null);
    try {
        $st = $db->prepare("SELECT step_key, label, days_allowed, sort_order FROM sla_steps WHERE active = 1 AND track IN ('common', ?) ORDER BY sort_order");
        $st->execute([$wt]);
        $steps = $st->fetchAll();
    } catch (Throwable) {
        $steps = $db->query("SELECT step_key, label, days_allowed, sort_order FROM sla_steps WHERE active = 1 ORDER BY sort_order")->fetchAll();
    }
    foreach ($steps as &$s) { $s['days_allowed'] = (int)$s['days_allowed']; $s['sort_order'] = (int)$s['sort_order']; }
    unset($s);
    json_out([
        'work_track'   => $wt,
        'steps'        => $steps,
        'can_edit'     => in_array($actor['role'], SLA_EDIT_ROLES, true),
        'cap_to_system'=> sla_capped_to_system($actor['role']),
    ]);
}

if ($method === 'GET') {
    $rows = $db->query("
        SELECT s.*, u.display_name AS updated_by_name
        FROM sla_steps s
        LEFT JOIN users u ON u.id = s.updated_by
        ORDER BY s.sort_order
    ")->fetchAll();
    // cast types
    foreach ($rows as &$r) {
        $r['days_allowed'] = (int)$r['days_allowed'];
        $r['sort_order']   = (int)$r['sort_order'];
        $r['active']       = (bool)$r['active'];
    }
    json_out($rows);
}

if (!in_array($actor['role'], SLA_EDIT_ROLES, true)) err('ไม่มีสิทธิ์แก้ไขการตั้งค่า SLA', 403);

if ($method === 'PATCH' && $id > 0) {
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $days = isset($body['days_allowed']) ? (int)$body['days_allowed'] : null;
    $note = isset($body['note']) ? trim($body['note']) : null;

    if ($days !== null && ($days < 1 || $days > 3650)) err('จำนวนวันต้องอยู่ระหว่าง 1 ถึง 3650');

    $sets = [];
    $vals = [];
    if ($days !== null) { $sets[] = 'days_allowed = ?'; $vals[] = $days; }
    if ($note !== null) { $sets[] = 'note = ?';         $vals[] = $note ?: null; }
    if (empty($sets))   err('ไม่มีข้อมูลที่ต้องการแก้ไข');

    $sets[]  = 'updated_by = ?';
    $vals[]  = (int)$actor['id'];
    $vals[]  = $id;

    $db->prepare("UPDATE sla_steps SET " . implode(', ', $sets) . " WHERE id = ?")
       ->execute($vals);

    audit('sla_step_update', (string)$id, "days={$days}");

    $row = $db->prepare("
        SELECT s.*, u.display_name AS updated_by_name
        FROM sla_steps s LEFT JOIN users u ON u.id = s.updated_by
        WHERE s.id = ?
    ");
    $row->execute([$id]);
    $r = $row->fetch();
    $r['days_allowed'] = (int)$r['days_allowed'];
    $r['active']       = (bool)$r['active'];
    json_out($r);
}

err('Method not allowed', 405);
