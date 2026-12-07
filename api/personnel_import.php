<?php
/**
 * api/personnel_import.php — นำเข้า "โครงสร้างบุคลากร" จากไฟล์ CSV (admin)
 *
 * POST multipart: file (CSV UTF-8 / Windows-874)
 *   dry_run=1          ตรวจสอบอย่างเดียว ไม่บันทึก (แสดงสิ่งที่จะเกิดขึ้น)
 *   sync=1             บุคลากรที่ไม่มีในไฟล์ = ยุติการทำงาน → ปิดใช้งานบุคลากร + บัญชีผู้ใช้ที่ผูกอยู่
 *   default_password   passwordเริ่มต้นของบัญชีใหม่ (ต้องเปลี่ยนเมื่อเข้าใช้ครั้งแรก)
 *
 * คอลัมน์ (แถวแรกเป็นหัวตาราง):
 *   officer_id         รหัสบุคลากรเดิม (ว่าง = หาจาก username / ชื่อ ถ้าไม่พบจะสร้างรหัสใหม่)
 *   name*              ชื่อ-สกุล
 *   job_title          ตำแหน่ง
 *   duty               หน้าที่ / ตำแหน่งทางการบริหาร
 *   group_name         กลุ่มงาน / ฝ่าย (สร้างกลุ่มให้ถ้ายังไม่มี และเพิ่มเป็นสมาชิก)
 *   init               อักษรย่อ
 *   username           บัญชีผู้ใช้ (ว่าง = ไม่สร้างบัญชี แต่ถ้ามีบัญชีผูกอยู่แล้วจะอัปเดตให้)
 *   role               บทบาทส่วนตัว (ว่าง = คงเดิม / บัญชีใหม่ = officer)
 *   group_leader_role  ถ้าระบุ = เป็นหัวหน้ากลุ่มของ group_name ในบทบาทนี้ (บทบาทที่ 2)
 *   extra_roles        บทบาทเพิ่มเติม คั่นด้วย | (ถ้ามีคอลัมน์นี้ ค่าว่าง = ล้างบทบาทเพิ่มเติม)
 *
 * ผู้ที่มีหลายบทบาท: บทบาทส่วนตัว (role) + บทบาทหัวหน้ากลุ่ม (group_leader_role)
 *   เช่น ผอ.สำนัก ที่เป็น ผอ.กลุ่มด้วย → role=dir_admin, group_leader_role=dir_legal
 * บัญชีที่ไม่ได้ผูกกับบุคลากร (ผู้บริหาร Vocational Education Commission, admin) ไม่ถูกแตะต้อง
 */
require_once __DIR__ . '/_common.php';

$actor = require_auth();
if ($actor['role'] !== 'admin') err('เฉพาะผู้ดูแลระบบ', 403);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);
if (empty($_FILES['file']['tmp_name']) || !is_uploaded_file($_FILES['file']['tmp_name'])) err('กรุณาเลือกไฟล์ CSV');
if ($_FILES['file']['size'] > 2 * 1024 * 1024) err('ไฟล์ใหญ่เกิน 2 MB');

$db         = getDB();
$me         = (int)$actor['id'];
$dryRun     = !empty($_POST['dry_run']);
$sync       = !empty($_POST['sync']);
$defaultPwd = (string)($_POST['default_password'] ?? '');

const PI_ROLES = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];

/* ── อ่าน CSV ── */
$raw = file_get_contents($_FILES['file']['tmp_name']);
$raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw);
if (!mb_check_encoding($raw, 'UTF-8')) {
    $conv = @iconv('CP874', 'UTF-8//IGNORE', $raw);
    $raw  = $conv !== false ? $conv : mb_convert_encoding($raw, 'UTF-8', 'Windows-874');
}
$fh = fopen('php://temp', 'r+'); fwrite($fh, $raw); rewind($fh);
$header = fgetcsv($fh, 0, ',', '"', '');
if (!$header) err('ไฟล์ว่างหรือรูปแบบไม่ถูกต้อง');
$header = array_map(fn($h) => strtolower(trim((string)$h)), $header);
if (!in_array('name', $header, true)) err('ไม่พบคอลัมน์ name ในแถวหัวตาราง — ดาวน์โหลดแม่แบบจากหน้านี้');

/** จัดรูปข้อความ: NFC, ตัด zero-width/nbsp, รวม "ํา" (U+0E4D U+0E32 — มักติดมาจากการคัดลอก PDF) เป็น "ำ", ช่องว่างเดียว */
$norm = function (string $s): string {
    if (class_exists('Normalizer')) $s = Normalizer::normalize($s, Normalizer::FORM_C) ?: $s;
    $s = preg_replace('/[\x{200B}-\x{200D}\x{FEFF}\x{00A0}]/u', ' ', $s);
    $s = str_replace("\u{0E4D}\u{0E32}", "\u{0E33}", $s);
    return preg_replace('/\s+/u', ' ', trim($s));
};
/** คีย์เทียบชื่อ: จัดรูปแล้วตัดช่องว่างทั้งหมด */
$nameKey = fn(string $s): string => preg_replace('/\s+/u', '', $norm($s));

/* ── ข้อมูลปัจจุบัน ── */
$officers = []; $byName = [];
foreach ($db->query('SELECT id, name, active FROM officers')->fetchAll() as $o) {
    $officers[$o['id']] = $o;
    $k = $nameKey($o['name']);
    // ชื่อซ้ำ: ให้คนที่ยังทำงานอยู่ก่อน
    if (!isset($byName[$k]) || ((int)$o['active'] && !(int)$officers[$byName[$k]]['active'])) $byName[$k] = $o['id'];
}
$users = []; $userByOfficer = [];
foreach ($db->query('SELECT id, username, display_name, role, officer_id, active FROM users')->fetchAll() as $u) {
    $users[strtolower($u['username'])] = $u;
    if ($u['officer_id'] !== null && ($u['active'] || !isset($userByOfficer[$u['officer_id']]))) $userByOfficer[$u['officer_id']] = $u;
}
$groupIds = [];
$groupNames = []; // คีย์ → ชื่อกลุ่มตามที่บันทึกในระบบ (ใช้ชื่อเดิมถ้าต่างกันแค่รูปแบบตัวอักษร)
foreach ($db->query('SELECT id, name FROM `groups`')->fetchAll() as $g) {
    $groupIds[$nameKey($g['name'])] = (int)$g['id'];
    $groupNames[$nameKey($g['name'])] = $g['name'];
}

$nextId = function () use (&$officers): string {
    $n = 1;
    foreach (array_keys($officers) as $id) if (preg_match('/^o(\d+)$/', $id, $m)) $n = max($n, (int)$m[1] + 1);
    return 'o' . $n;
};

/* ── ตรวจทีละแถว ── */
$rows = []; $plan = []; $seenOff = []; $matchedOff = []; $seenUser = []; $leaders = []; $line = 1; $errors = 0;
while (($cells = fgetcsv($fh, 0, ',', '"', '')) !== false) {
    $line++;
    if (count(array_filter($cells, fn($c) => trim((string)$c) !== '')) === 0) continue;
    $r = [];
    foreach ($header as $i => $h) $r[$h] = $norm((string)($cells[$i] ?? ''));
    $res = ['line' => $line, 'name' => $r['name'] ?? '', 'officer_id' => '', 'username' => $r['username'] ?? '',
            'group_name' => $r['group_name'] ?? '', 'role' => $r['role'] ?? '', 'group_leader_role' => $r['group_leader_role'] ?? '',
            'officer_action' => '', 'user_action' => '', 'status' => 'ok', 'message' => ''];
    $fail = function (string $m) use (&$res, &$rows, &$errors) { $res['status'] = 'error'; $res['message'] = $m; $rows[] = $res; $errors++; };

    $name = $r['name'] ?? '';
    if ($name === '') { $fail('ไม่ได้ระบุชื่อ'); continue; }
    $role = $r['role'] ?? '';
    if ($role !== '' && !in_array($role, PI_ROLES, true)) { $fail("role ไม่ถูกต้อง: {$role}"); continue; }
    $lrole = $r['group_leader_role'] ?? '';
    if ($lrole !== '' && !in_array($lrole, PI_ROLES, true)) { $fail("group_leader_role ไม่ถูกต้อง: {$lrole}"); continue; }
    $group = $r['group_name'] ?? '';
    if ($group !== '' && isset($groupNames[$nameKey($group)])) $group = $groupNames[$nameKey($group)];
    if ($lrole !== '' && $group === '') { $fail('ระบุ group_leader_role แต่ไม่ได้ระบุ group_name'); continue; }
    if ($lrole !== '' && isset($leaders[$group])) { $fail("กลุ่ม \"{$group}\" มีหัวหน้าซ้ำ (บรรทัด {$leaders[$group]})"); continue; }

    $extraRoles = null; // null = ไม่มีคอลัมน์ → คงเดิม
    if (array_key_exists('extra_roles', $r)) {
        $bad = array_diff(array_filter(array_map('trim', preg_split('/[|;,]/', $r['extra_roles']))), PI_ROLES);
        if ($bad) { $fail('extra_roles ไม่ถูกต้อง: ' . implode(', ', $bad)); continue; }
        $extraRoles = array_values(array_filter(user_roles_parse(preg_split('/[|;,]/', $r['extra_roles'])), fn($x) => $x !== $role));
    }
    $username = $r['username'] ?? '';
    if ($username !== '' && !preg_match('/^[a-zA-Z0-9_@.]+$/', $username)) { $fail('username ใช้ได้เฉพาะ a-z A-Z 0-9 _ @ .'); continue; }
    $ukey = strtolower($username);
    if ($username !== '' && isset($seenUser[$ukey])) { $fail("username ซ้ำในไฟล์ (บรรทัด {$seenUser[$ukey]})"); continue; }
    $user = $username !== '' ? ($users[$ukey] ?? null) : null;
    if ($user && $user['role'] === 'admin') { $fail('ไม่แก้ไขบัญชีผู้ดูแลระบบผ่านการนำเข้า'); continue; }
    if ($user && (int)$user['id'] === $me) { $fail('ไม่สามารถแก้ไขบัญชีตัวเองด้วยการนำเข้า'); continue; }

    // หาบุคลากร: officer_id → บัญชีที่ผูก → ชื่อ → สร้างใหม่
    $oid = $r['officer_id'] ?? '';
    if ($oid !== '' && !preg_match('/^[a-zA-Z0-9_\-]{1,10}$/', $oid)) { $fail("รหัสบุคลากร '{$oid}' ไม่ถูกต้อง"); continue; }
    if ($oid === '' && $user && $user['officer_id'] !== null && isset($officers[$user['officer_id']])) $oid = $user['officer_id'];
    if ($oid === '' && isset($byName[$nameKey($name)])) $oid = $byName[$nameKey($name)];
    $isNewOfficer = $oid === '' || !isset($officers[$oid]);
    if ($oid === '') { $oid = $nextId(); }
    if (isset($seenOff[$oid])) { $fail("บุคลากร {$oid} ซ้ำในไฟล์ (บรรทัด {$seenOff[$oid]})"); continue; }
    if ($isNewOfficer) $officers[$oid] = ['id' => $oid, 'name' => $name, 'active' => 1]; // จองรหัส
    $res['officer_id'] = $oid;
    $res['officer_action'] = $isNewOfficer ? 'create' : ((int)$officers[$oid]['active'] ? 'update' : 'reactivate');

    // บัญชีผู้ใช้: username ที่ระบุ หรือบัญชีที่ผูกกับบุคลากรอยู่แล้ว
    $matchedOff[$oid] = true; // มีในไฟล์ — ไม่นับเป็นผู้ยุติการทำงาน แม้แถวนี้จะผิดพลาด
    $linked = $userByOfficer[$oid] ?? null;
    $note = '';
    // บุคลากรมีบัญชีอยู่แล้ว และ username ในไฟล์ยังไม่มีในระบบ (หรือไม่ได้ระบุ) → ใช้บัญชีเดิม
    if (!$user && $linked) {
        if ($username !== '' && strtolower($username) !== strtolower($linked['username'])) $note = "ใช้บัญชีเดิม {$linked['username']} (ไม่สร้าง {$username})";
        $user = $linked; $res['username'] = $linked['username'];
    }
    if ($user && $linked && (int)$linked['id'] !== (int)$user['id'] && $linked['active']) {
        $fail("บุคลากร {$oid} ผูกกับบัญชี {$linked['username']} อยู่แล้ว"); continue;
    }
    if ($username !== '' && !$user && strlen($defaultPwd) < 6) { $fail('ต้องกำหนดpasswordเริ่มต้น (อย่างน้อย 6 ตัวอักษร) เพื่อสร้างบัญชีใหม่'); continue; }
    if ($user && $user['role'] === 'admin') { $fail('ไม่แก้ไขบัญชีผู้ดูแลระบบผ่านการนำเข้า'); continue; }
    $res['user_action'] = $user ? ($user['active'] ? 'update' : 'reactivate') : ($username !== '' ? 'create' : '');

    $seenOff[$oid] = $line;
    if ($username !== '') $seenUser[$ukey] = $line;
    if ($lrole !== '') $leaders[$group] = $line;

    $msgs = $note !== '' ? [$note] : [];
    if (!$isNewOfficer && $officers[$oid]['name'] !== $name) {
        $msgs[] = $nameKey($officers[$oid]['name']) === $nameKey($name) ? 'ปรับรูปแบบตัวอักษรของชื่อ' : "เปลี่ยนชื่อจาก \"{$officers[$oid]['name']}\"";
    }
    if ($group !== '' && !isset($groupIds[$nameKey($group)])) $msgs[] = "สร้างกลุ่มใหม่ \"{$group}\"";
    if ($user && $role !== '' && $user['role'] !== $role) $msgs[] = "เปลี่ยนบทบาทจาก {$user['role']}";
    $res['message'] = implode(' · ', $msgs);
    $rows[] = $res;
    $plan[] = ['oid' => $oid, 'new' => $isNewOfficer, 'name' => $name, 'job_title' => $r['job_title'] ?? '', 'duty' => $r['duty'] ?? '',
               'group' => $group, 'init' => $r['init'] ?? '', 'role' => $role, 'lrole' => $lrole,
               'user' => $user, 'username' => $username, 'extra' => $extraRoles];
}
fclose($fh);
if (!$rows) err('ไม่พบข้อมูลบุคลากรในไฟล์');

/* ── บุคลากรที่จะยุติการทำงาน (sync) ── */
$deactivate = [];
if ($sync) {
    foreach ($officers as $oid => $o) {
        if (isset($seenOff[$oid]) || isset($matchedOff[$oid])) continue;
        $lu = $userByOfficer[$oid] ?? null;
        $uname = ($lu && $lu['active'] && $lu['role'] !== 'admin' && (int)$lu['id'] !== $me) ? $lu['username'] : null;
        // บุคลากรที่ปิดไปแล้ว แต่บัญชียังใช้งานได้ → ปิดบัญชีด้วย
        if (!(int)$o['active'] && !$uname) continue;
        $deactivate[] = ['officer_id' => $oid, 'name' => $o['name'], 'username' => $uname];
    }
}

$summary = [
    'rows'        => count($rows),
    'errors'      => $errors,
    'officer_new' => count(array_filter($rows, fn($x) => $x['officer_action'] === 'create')),
    'user_new'    => count(array_filter($rows, fn($x) => $x['user_action'] === 'create')),
    'deactivate'  => count($deactivate),
];

if ($dryRun || $errors) {
    json_out(['dry_run' => true, 'summary' => $summary, 'rows' => $rows, 'deactivate' => $deactivate,
              'blocked' => !$dryRun && $errors > 0]);
}

/* ── บันทึก ── */
$hasMcp = (bool)$db->query("SHOW COLUMNS FROM users LIKE 'must_change_password'")->fetch();
$db->beginTransaction();
try {
    $upOff = $db->prepare("INSERT INTO officers (id, name, job_title, duty, group_name, init, active) VALUES (?,?,?,?,?,?,1)
                           ON DUPLICATE KEY UPDATE name=VALUES(name), job_title=VALUES(job_title), duty=VALUES(duty),
                             group_name=VALUES(group_name), init=VALUES(init), active=1");
    $insGroup  = $db->prepare('INSERT IGNORE INTO `groups` (name) VALUES (?)');
    $getGroup  = $db->prepare('SELECT id FROM `groups` WHERE name = ?');
    $addMember = $db->prepare('INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)');
    $groupsInFile = [];

    foreach ($plan as $p) {
        $upOff->execute([$p['oid'], $p['name'], $p['job_title'] ?: null, $p['duty'] ?: null, $p['group'] ?: null, $p['init'] ?: null]);

        $gid = null;
        if ($p['group'] !== '') {
            $gk = $nameKey($p['group']);
            if (!isset($groupIds[$gk])) {
                $insGroup->execute([$p['group']]);
                $getGroup->execute([$p['group']]);
                $groupIds[$gk] = (int)$getGroup->fetchColumn();
            }
            $gid = $groupIds[$gk];
            $groupsInFile[$gid] = $groupsInFile[$gid] ?? null;
        }

        $uid = null;
        if ($p['user']) {
            $uid = (int)$p['user']['id'];
            $sets = 'display_name=?, init=?, job_title=?, group_name=?, officer_id=?, active=1';
            $vals = [$p['name'], $p['init'] ?: null, $p['job_title'] ?: null, $p['group'] ?: null, $p['oid']];
            if ($p['role'] !== '') { $sets .= ', role=?'; $vals[] = $p['role']; }
            $vals[] = $uid;
            $db->prepare("UPDATE users SET {$sets} WHERE id=?")->execute($vals);
        } elseif ($p['username'] !== '') {
            $cols = 'username, password_hash, display_name, role, init, job_title, group_name, officer_id' . ($hasMcp ? ', must_change_password' : '');
            $vals = [$p['username'], password_hash($defaultPwd, PASSWORD_BCRYPT, ['cost' => 10]), $p['name'], $p['role'] ?: 'officer',
                     $p['init'] ?: null, $p['job_title'] ?: null, $p['group'] ?: null, $p['oid']];
            if ($hasMcp) $vals[] = 1;
            $db->prepare("INSERT INTO users ({$cols}) VALUES (" . implode(',', array_fill(0, count($vals), '?')) . ')')->execute($vals);
            $uid = (int)$db->lastInsertId();
        }

        if ($uid && $p['extra'] !== null) {
            $db->prepare('UPDATE users SET extra_roles=? WHERE id=?')->execute([$p['extra'] ? implode(',', $p['extra']) : null, $uid]);
        }
        if ($uid && $gid) {
            // โครงสร้างใหม่: สมาชิกกลุ่มตามไฟล์เท่านั้น
            if ($sync) $db->prepare('DELETE FROM group_members WHERE user_id = ? AND group_id <> ?')->execute([$uid, $gid]);
            $addMember->execute([$gid, $uid]);
        }
        if ($gid && $p['lrole'] !== '') $groupsInFile[$gid] = ['uid' => $uid, 'role' => $p['lrole']];
    }

    // หัวหน้ากลุ่ม (บทบาทที่ 2) — กลุ่มที่อยู่ในไฟล์: ตามไฟล์ (sync: ไม่มีหัวหน้าในไฟล์ = ล้าง)
    foreach ($groupsInFile as $gid => $lead) {
        if ($lead) $db->prepare('UPDATE `groups` SET leader_id=?, leader_role=? WHERE id=?')->execute([$lead['uid'], $lead['role'], $gid]);
        elseif ($sync) $db->prepare('UPDATE `groups` SET leader_id=NULL, leader_role=NULL WHERE id=?')->execute([$gid]);
    }

    // ยุติการทำงาน
    foreach ($deactivate as $d) {
        $db->prepare('UPDATE officers SET active=0 WHERE id=?')->execute([$d['officer_id']]);
        if ($d['username']) {
            $u = $users[strtolower($d['username'])];
            $db->prepare('UPDATE users SET active=0 WHERE id=?')->execute([(int)$u['id']]);
            $db->prepare('UPDATE `groups` SET leader_id=NULL, leader_role=NULL WHERE leader_id=?')->execute([(int)$u['id']]);
            $db->prepare('UPDATE users SET delegate_user_id=NULL WHERE delegate_user_id=?')->execute([(int)$u['id']]);
        }
    }
    $db->commit();
} catch (Throwable $e) {
    $db->rollBack();
    err('นำเข้าไม่สำเร็จ: ' . $e->getMessage(), 500);
}
foreach ($deactivate as $d) {
    if ($d['username']) sec_session_revoke_user($db, (int)$users[strtolower($d['username'])]['id'], $me, 'ยุติการทำงาน (นำเข้าโครงสร้างบุคลากร)');
}

audit('personnel_import', null, sprintf('นำเข้าโครงสร้างบุคลากร %s: %d คน, บุคลากรใหม่ %d, บัญชีใหม่ %d, ยุติการทำงาน %d',
    $_FILES['file']['name'] ?? 'CSV', $summary['rows'], $summary['officer_new'], $summary['user_new'], $summary['deactivate']));

json_out(['dry_run' => false, 'summary' => $summary, 'rows' => $rows, 'deactivate' => $deactivate]);
