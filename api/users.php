<?php
require_once __DIR__ . '/_common.php';

$actor  = require_user_manager();
$method = $_SERVER['REQUEST_METHOD'];
$id     = isset($_GET['id']) ? (int)$_GET['id'] : 0;
$db     = getDB();

/* ----------------------------------------------------------------
   GET /api/users.php — รายการ users ทั้งหมด
---------------------------------------------------------------- */
if ($method === 'GET') {
    $hasGM = (bool)$db->query("SHOW TABLES LIKE 'group_members'")->fetchColumn();
    $groupsSel = $hasGM
        ? "(SELECT GROUP_CONCAT(g.name ORDER BY g.name SEPARATOR '||') FROM group_members gm JOIN `groups` g ON g.id = gm.group_id WHERE gm.user_id = u.id)"
        : "u.group_name";
    // ฐานข้อมูลที่ติดตั้งก่อนมีคอลัมน์ email / must_change_password ยังต้องแสดงรายชื่อได้
    $ucols = array_column($db->query("SHOW COLUMNS FROM users")->fetchAll(), 'Field');
    $emailSel = in_array('email', $ucols, true) ? 'u.email' : 'NULL AS email';
    $mcpSel   = in_array('must_change_password', $ucols, true) ? 'u.must_change_password' : '0 AS must_change_password';
    $mcpSel  .= in_array('totp_enabled', $ucols, true) ? ', u.totp_enabled' : ', 0 AS totp_enabled';
    $mcpSel  .= in_array('extra_roles', $ucols, true) ? ', u.extra_roles' : ', NULL AS extra_roles';
    // บทบาทจากการเป็นหัวหน้ากลุ่ม (แสดงประกอบ — แก้ที่หน้าจัดการกลุ่ม)
    $mcpSel  .= ", (SELECT GROUP_CONCAT(CONCAT(g2.leader_role, '|', g2.name) SEPARATOR '||') FROM `groups` g2 WHERE g2.leader_id = u.id AND g2.leader_role IS NOT NULL) AS leader_concat";
    $hasSess  = (bool)$db->query("SHOW TABLES LIKE 'user_sessions'")->fetchColumn();
    $mcpSel  .= $hasSess
        ? ", (SELECT COUNT(*) FROM user_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.last_seen > NOW() - INTERVAL 30 DAY) AS active_sessions"
        : ', 0 AS active_sessions';
    $rows = $db->query(
        "SELECT u.id, u.username, u.display_name, $emailSel, $mcpSel, u.role, u.init, u.job_title, u.group_name, u.officer_id,
                u.active, u.can_manage_users, u.avatar_path, u.created_at,
                $groupsSel AS groups_concat,
                (SELECT gr.role FROM group_roles gr
                 JOIN `groups` g ON g.id = gr.group_id
                 WHERE g.name = u.group_name
                 ORDER BY gr.role LIMIT 1) AS group_role
         FROM users u ORDER BY u.role, u.display_name"
    )->fetchAll();
    foreach ($rows as &$r) {
        $r['groups'] = $r['groups_concat'] ? explode('||', $r['groups_concat']) : ($r['group_name'] ? [$r['group_name']] : []);
        unset($r['groups_concat']);
        $r['extra_roles'] = user_roles_parse($r['extra_roles'] ?? '');
        $r['leader_roles'] = [];
        foreach (array_filter(explode('||', (string)($r['leader_concat'] ?? ''))) as $lc) {
            [$lr, $lg] = array_pad(explode('|', $lc, 2), 2, '');
            $r['leader_roles'][] = ['role' => $lr, 'group' => $lg];
        }
        unset($r['leader_concat']);
    }
    json_out($rows);
}

/* ----------------------------------------------------------------
   POST /api/users.php — สร้าง user ใหม่
---------------------------------------------------------------- */
if ($method === 'POST' && !isset($_GET['action'])) {
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    $username     = trim($b['username']     ?? '');
    $display_name = trim($b['display_name'] ?? '');
    $password     = $b['password']    ?? '';
    $role         = $b['role']        ?? 'officer';
    $officer_id   = $b['officer_id']  ?: null;
    $can_mgr      = !empty($b['can_manage_users']) ? 1 : 0;

    // ถ้าเชื่อมกับบุคลากร ดึง display_name/init/job_title/group_name จาก officers อัตโนมัติ
    $init = null; $job_title = null; $group_name = null;
    if ($officer_id) {
        $off = $db->prepare('SELECT name, init, job_title, group_name FROM officers WHERE id=?');
        $off->execute([$officer_id]);
        $off = $off->fetch();
        if ($off) {
            if ($display_name === '') $display_name = $off['name'];
            $init       = $off['init']       ?: null;
            $job_title  = $off['job_title']  ?: null;
            $group_name = $off['group_name'] ?: null;
        }
    }

    if ($username === '')     err('กรุณาระบุชื่อผู้ใช้');
    if ($display_name === '') err('กรุณาระบุชื่อแสดง (หรือเลือกบุคลากรที่เชื่อมโยง)');
    if (strlen($password) < 6) err('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');

    $validRoles = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];
    $role = ($role === '' || $role === null) ? null : $role;
    if ($role !== null && !in_array($role, $validRoles)) err('role ไม่ถูกต้อง');

    // ป้องกัน non-admin สร้าง admin
    if ($role === 'admin' && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์สร้างบัญชี admin', 403);
    // dir_legal สร้างได้เฉพาะ officer / head_secretary / null
    if (is_dir_legal($actor['role']) && !in_array($role, ['officer','head_secretary',null])) err('ไม่มีสิทธิ์กำหนด role นี้', 403);

    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);

    try {
        $email_val = filter_var(trim($b['email'] ?? ''), FILTER_VALIDATE_EMAIL) ?: null;
        $db->prepare(
            "INSERT INTO users (username, password_hash, display_name, email, role, init, job_title, group_name, officer_id, can_manage_users)
             VALUES (?,?,?,?,?,?,?,?,?,?)"
        )->execute([$username, $hash, $display_name, $email_val, $role, $init ?: null, $job_title ?: null, $group_name ?: null, $officer_id, $can_mgr]);
    } catch (PDOException $e) {
        if (str_contains($e->getMessage(), 'Duplicate')) err("ชื่อผู้ใช้ '{$username}' มีอยู่แล้ว");
        throw $e;
    }

    $newId = (int)$db->lastInsertId();
    if (!empty($b['must_change_password'])) {
        try { $db->prepare('UPDATE users SET must_change_password=1 WHERE id=?')->execute([$newId]); } catch (Throwable) {}
    }
    $extra = array_values(array_filter(user_roles_parse($b['extra_roles'] ?? []), fn($r) => $r !== $role
        && ($r !== 'admin' || $actor['role'] === 'admin')
        && (!is_dir_legal($actor['role']) || in_array($r, ['officer','head_secretary'], true))));
    if ($extra) {
        try { $db->prepare('UPDATE users SET extra_roles=? WHERE id=?')->execute([implode(',', $extra), $newId]); } catch (Throwable) {}
    }
    audit('user_create', (string)$newId, "สร้างบัญชี {$username}");
    $row = $db->prepare('SELECT id,username,display_name,email,role,init,job_title,group_name,officer_id,active,can_manage_users FROM users WHERE id=?');
    $row->execute([$newId]);
    json_out($row->fetch(), 201);
}

/* ----------------------------------------------------------------
   PATCH /api/users.php?id= — แก้ไข user
---------------------------------------------------------------- */
if ($method === 'PATCH' && $id) {
    $b = json_decode(file_get_contents('php://input'), true) ?? [];

    // ดึงข้อมูลเดิม
    $cur = $db->prepare('SELECT * FROM users WHERE id=?');
    $cur->execute([$id]);
    $cur = $cur->fetch();
    if (!$cur) err('ไม่พบผู้ใช้', 404);

    // ป้องกันแก้ admin ถ้าไม่ใช่ admin
    if ($cur['role'] === 'admin' && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์แก้ไขบัญชี admin', 403);

    // ถ้า officer_id เปลี่ยน ดึง display_name/init/job_title/group_name จาก officers อัตโนมัติ
    if (array_key_exists('officer_id', $b) && $b['officer_id'] && $b['officer_id'] != $cur['officer_id']) {
        $off = $db->prepare('SELECT name, init, job_title, group_name FROM officers WHERE id=?');
        $off->execute([$b['officer_id']]);
        $off = $off->fetch();
        if ($off) {
            if (empty($b['display_name'])) $b['display_name'] = $off['name'];
            $b['init']       = $off['init']       ?: null;
            $b['job_title']  = $off['job_title']  ?: null;
            $b['group_name'] = $off['group_name'] ?: null;
        }
    }

    $allowed = ['display_name','email','role','init','job_title','group_name','officer_id','active','can_manage_users'];
    $sets = []; $vals = [];

    // admin เปลี่ยน username ได้
    if ($actor['role'] === 'admin' && array_key_exists('username', $b)) {
        $newUsername = trim($b['username'] ?? '');
        if ($newUsername === '') err('ชื่อผู้ใช้ห้ามว่าง');
        if (!preg_match('/^[a-zA-Z0-9_@.]+$/', $newUsername)) err('ชื่อผู้ใช้ใช้ได้เฉพาะ a-z A-Z 0-9 _ @ .');
        // ตรวจ duplicate (ยกเว้นตัวเอง)
        $dup = $db->prepare('SELECT id FROM users WHERE username=? AND id!=?');
        $dup->execute([$newUsername, $id]);
        if ($dup->fetch()) err("ชื่อผู้ใช้ '{$newUsername}' มีอยู่แล้ว");
        $sets[] = '`username` = ?';
        $vals[] = $newUsername;
    }

    foreach ($allowed as $col) {
        if (!array_key_exists($col, $b)) continue;
        if ($col === 'role') {
            $validRoles = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];
            if ($b[$col] !== null && $b[$col] !== '' && !in_array($b[$col], $validRoles)) err('role ไม่ถูกต้อง');
            if ($b[$col] === 'admin' && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์ตั้ง role admin', 403);
            if (is_dir_legal($actor['role']) && !in_array($b[$col], ['officer','head_secretary',''])) err('ไม่มีสิทธิ์กำหนด role นี้', 403);
            $b[$col] = ($b[$col] === '' || $b[$col] === null) ? null : $b[$col];
            // ถ้า role=NULL แต่ column ยังไม่ nullable (migration [15] ยังไม่รัน) → skip
            if ($b[$col] === null) {
                $colInfo = $db->query("SHOW COLUMNS FROM users LIKE 'role'")->fetch();
                if ($colInfo && $colInfo['Null'] === 'NO') {
                    continue; // ไม่ update role ถ้า column ยังเป็น NOT NULL
                }
            }
        }
        $sets[] = "`{$col}` = ?";
        $vals[] = $b[$col] === '' ? null : $b[$col];
    }
    // บทบาทเพิ่มเติม (ผู้ที่มีหลายบทบาท)
    if (array_key_exists('extra_roles', $b)) {
        $extra = user_roles_parse($b['extra_roles'] ?? []);
        if (in_array('admin', $extra, true) && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์ตั้ง role admin', 403);
        if (is_dir_legal($actor['role']) && array_diff($extra, ['officer','head_secretary'])) err('ไม่มีสิทธิ์กำหนด role นี้', 403);
        $primary = array_key_exists('role', $b) ? $b['role'] : null;
        $extra = array_values(array_filter($extra, fn($r) => $r !== $primary));
        $sets[] = '`extra_roles` = ?';
        $vals[] = $extra ? implode(',', $extra) : null;
    }
    if (empty($sets)) err('ไม่มีข้อมูลที่จะแก้ไข');

    $vals[] = $id;
    $db->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id=?')->execute($vals);
    if (array_key_exists('active', $b) && !$b['active'] && $id !== (int)$actor['id']) {
        sec_session_revoke_user($db, $id, (int)$actor['id'], 'ปิดใช้งานบัญชี');
    }
    audit('user_update', (string)$id, implode(', ', array_keys(array_intersect_key($b, array_flip(array_merge($allowed, ['extra_roles']))))));

    $row = $db->prepare('SELECT id,username,display_name,email,role,init,job_title,group_name,officer_id,active,can_manage_users,avatar_path,extra_roles FROM users WHERE id=?');
    $row->execute([$id]);
    $out = $row->fetch();
    $out['extra_roles'] = user_roles_parse($out['extra_roles'] ?? '');
    json_out($out);
}

/* ----------------------------------------------------------------
   DELETE /api/users.php?id= — ปิดใช้งาน (soft delete)
---------------------------------------------------------------- */
if ($method === 'DELETE' && $id) {
    if ($id === (int)$actor['id']) err('ไม่สามารถลบบัญชีตัวเองได้');

    $cur = $db->prepare('SELECT role FROM users WHERE id=?');
    $cur->execute([$id]);
    $cur = $cur->fetch();
    if (!$cur) err('ไม่พบผู้ใช้', 404);
    if ($cur['role'] === 'admin' && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์ลบบัญชี admin', 403);

    $db->prepare('UPDATE users SET active=0 WHERE id=?')->execute([$id]);
    $n = sec_session_revoke_user($db, $id, (int)$actor['id'], 'ปิดใช้งานบัญชี');
    audit('user_deactivate', (string)$id, "ระงับเซสชัน {$n} รายการ");
    json_out(['ok' => true]);
}

/* ----------------------------------------------------------------
   POST /api/users.php?action=reset_pass&id= — รีเซ็ตรหัสผ่าน
---------------------------------------------------------------- */
if ($method === 'POST' && ($_GET['action'] ?? '') === 'reset_pass' && $id) {
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    $newPass = $b['password'] ?? '';
    if (strlen($newPass) < 6) err('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');

    $cur = $db->prepare('SELECT role FROM users WHERE id=?');
    $cur->execute([$id]);
    $cur = $cur->fetch();
    if (!$cur) err('ไม่พบผู้ใช้', 404);
    if ($cur['role'] === 'admin' && $actor['role'] !== 'admin') err('ไม่มีสิทธิ์รีเซ็ตรหัสผ่าน admin', 403);

    $hash = password_hash($newPass, PASSWORD_BCRYPT, ['cost' => 12]);
    $db->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([$hash, $id]);
    if ($id !== (int)$actor['id']) sec_session_revoke_user($db, $id, (int)$actor['id'], 'รีเซ็ตรหัสผ่าน');
    if (array_key_exists('must_change_password', $b)) {
        try { $db->prepare('UPDATE users SET must_change_password=? WHERE id=?')->execute([!empty($b['must_change_password']) ? 1 : 0, $id]); } catch (Throwable) {}
    }
    audit('user_reset_pass', (string)$id);
    json_out(['ok' => true]);
}

/* ----------------------------------------------------------------
   POST /api/users.php?action=import_csv — นำเข้าผู้ใช้จากไฟล์ CSV (multipart: file)
     dry_run=1           → ตรวจสอบอย่างเดียว ไม่บันทึก
     default_password    → ใช้เมื่อแถวไม่ได้ระบุ password
     update_existing=1   → username ที่มีอยู่แล้ว: ตั้งรหัสผ่านใหม่ + บังคับเปลี่ยนรหัส
                           + ผูก officer_id / role (ถ้าระบุ) — ไม่งั้นจะข้าม
   คอลัมน์: username*, password, display_name, role, officer_id, email,
            can_manage_users, must_change_password (ค่าว่าง = 1)
   คอลัมน์อื่นที่ไม่รู้จัก (เช่น officer_name) จะถูกละไว้
---------------------------------------------------------------- */
if ($method === 'POST' && ($_GET['action'] ?? '') === 'import_csv') {
    if (empty($_FILES['file']['tmp_name']) || !is_uploaded_file($_FILES['file']['tmp_name'])) err('กรุณาเลือกไฟล์ CSV');
    if ($_FILES['file']['size'] > 2 * 1024 * 1024) err('ไฟล์ใหญ่เกิน 2 MB');
    $dryRun     = !empty($_POST['dry_run']);
    $updateExisting = !empty($_POST['update_existing']);
    $defaultPwd = (string)($_POST['default_password'] ?? '');

    $raw = file_get_contents($_FILES['file']['tmp_name']);
    $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw);               // ตัด UTF-8 BOM
    if (!mb_check_encoding($raw, 'UTF-8')) {                          // Excel ภาษาไทยมักบันทึกเป็น Windows-874
        $conv = @iconv('CP874', 'UTF-8//IGNORE', $raw);
        if ($conv === false) $conv = mb_convert_encoding($raw, 'UTF-8', 'Windows-874');
        $raw = $conv;
    }
    $fh = fopen('php://temp', 'r+'); fwrite($fh, $raw); rewind($fh);
    $header = fgetcsv($fh, 0, ',', '"', '');
    if (!$header) err('ไฟล์ว่างหรือรูปแบบไม่ถูกต้อง');
    $header = array_map(fn($h) => strtolower(trim((string)$h)), $header);
    if (!in_array('username', $header, true)) err('ไม่พบคอลัมน์ username ในแถวหัวตาราง');

    $validRoles = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];
    $officers = [];
    foreach ($db->query('SELECT id, name, init, job_title, group_name FROM officers')->fetchAll() as $o) $officers[$o['id']] = $o;
    $existing = [];
    foreach ($db->query('SELECT id, username, role, officer_id FROM users')->fetchAll() as $eu) $existing[strtolower($eu['username'])] = $eu;
    $linkedOfficers = []; // officer_id → user id ที่ผูกอยู่
    foreach ($db->query('SELECT id, officer_id FROM users WHERE officer_id IS NOT NULL AND active=1')->fetchAll() as $lo) $linkedOfficers[$lo['officer_id']] = (int)$lo['id'];
    $hasMcp = (bool)$db->query("SHOW COLUMNS FROM users LIKE 'must_change_password'")->fetch();
    $hasEmail = (bool)$db->query("SHOW COLUMNS FROM users LIKE 'email'")->fetch();

    $results = []; $toInsert = []; $seen = []; $line = 1;
    while (($cells = fgetcsv($fh, 0, ',', '"', '')) !== false) {
        $line++;
        if (count(array_filter($cells, fn($c) => trim((string)$c) !== '')) === 0) continue; // แถวว่าง
        $r = [];
        foreach ($header as $i => $h) $r[$h] = trim((string)($cells[$i] ?? ''));
        $username = $r['username'] ?? '';
        $res = ['line' => $line, 'username' => $username, 'display_name' => $r['display_name'] ?? '', 'role' => $r['role'] ?? '', 'officer_id' => $r['officer_id'] ?? ''];
        $fail = function ($msg) use (&$res, &$results) { $res['status'] = 'error'; $res['message'] = $msg; $results[] = $res; };

        if ($username === '') { $fail('ไม่ได้ระบุ username'); continue; }
        if (!preg_match('/^[a-zA-Z0-9_@.]+$/', $username)) { $fail('username ใช้ได้เฉพาะ a-z A-Z 0-9 _ @ .'); continue; }
        $key = strtolower($username);
        if (isset($seen[$key])) { $fail('username ซ้ำในไฟล์ (บรรทัด ' . $seen[$key] . ')'); continue; }
        $seen[$key] = $line;
        $cur = $existing[$key] ?? null;
        if ($cur && !$updateExisting) { $res['status'] = 'skip'; $res['message'] = 'มีบัญชีนี้อยู่แล้ว — ข้าม'; $results[] = $res; continue; }
        if ($cur && $cur['role'] === 'admin' && $actor['role'] !== 'admin') { $fail('ไม่มีสิทธิ์แก้ไขบัญชี admin'); continue; }
        if ($cur && (int)$cur['id'] === (int)$actor['id']) { $fail('ไม่สามารถแก้ไขบัญชีตัวเองด้วยการนำเข้า'); continue; }

        $officerId = ($r['officer_id'] ?? '') !== '' ? $r['officer_id'] : null;
        $off = null;
        if ($officerId !== null) {
            if (!isset($officers[$officerId])) { $fail("ไม่พบรหัสบุคลากร {$officerId}"); continue; }
            $off = $officers[$officerId];
            if (isset($linkedOfficers[$officerId]) && (!$cur || $linkedOfficers[$officerId] !== (int)$cur['id'])) {
                $res['status'] = 'skip'; $res['message'] = "บุคลากร {$officerId} ผูกกับบัญชีอื่นอยู่แล้ว — ข้าม"; $results[] = $res; continue;
            }
        }
        $displayName = ($r['display_name'] ?? '') !== '' ? $r['display_name'] : ($off['name'] ?? '');
        if ($displayName === '' && !$cur) { $fail('ไม่ได้ระบุ display_name หรือ officer_id'); continue; }
        $res['display_name'] = $displayName;

        $role = ($r['role'] ?? '') !== '' ? $r['role'] : null;
        if ($role !== null && !in_array($role, $validRoles, true)) { $fail("role ไม่ถูกต้อง: {$role}"); continue; }
        if ($role === 'admin' && $actor['role'] !== 'admin') { $fail('ไม่มีสิทธิ์สร้างบัญชี admin'); continue; }
        if (is_dir_legal($actor['role']) && !in_array($role, ['officer','head_secretary',null], true)) { $fail('ไม่มีสิทธิ์กำหนด role นี้'); continue; }

        $password = ($r['password'] ?? '') !== '' ? $r['password'] : $defaultPwd;
        if (strlen($password) < 6) { $fail('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร (หรือกำหนดรหัสผ่านเริ่มต้น)'); continue; }

        $email = ($r['email'] ?? '') !== '' ? filter_var($r['email'], FILTER_VALIDATE_EMAIL) : null;
        if ($email === false) { $fail('อีเมลไม่ถูกต้อง'); continue; }
        $flag = fn($v, $def) => $v === '' ? $def : (in_array(strtolower($v), ['1','y','yes','true','ใช่'], true) ? 1 : 0);

        $res['status'] = $cur ? 'update' : 'create';
        $res['message'] = $cur ? 'จะตั้งรหัสผ่านใหม่และอัปเดตบัญชีเดิม' : 'จะสร้างบัญชีใหม่';
        $results[] = $res;
        $toInsert[] = [
            'existing_id' => $cur ? (int)$cur['id'] : null,
            'username' => $username, 'password' => $password, 'display_name' => $displayName, 'email' => $email,
            'role' => $role, 'init' => $off['init'] ?? null, 'job_title' => $off['job_title'] ?? null,
            'group_name' => $off['group_name'] ?? null, 'officer_id' => $officerId,
            'can_manage_users' => $flag($r['can_manage_users'] ?? '', 0),
            'must_change_password' => $flag($r['must_change_password'] ?? '', 1),
        ];
        if ($officerId !== null) $linkedOfficers[$officerId] = $cur ? (int)$cur['id'] : -$line;
    }
    fclose($fh);

    $summary = ['create' => 0, 'update' => 0, 'skip' => 0, 'error' => 0];
    foreach ($results as $x) $summary[$x['status']]++;

    if (!$dryRun && $toInsert) {
        $cols = ['username','password_hash','display_name','role','init','job_title','group_name','officer_id','can_manage_users'];
        if ($hasEmail) $cols[] = 'email';
        if ($hasMcp)   $cols[] = 'must_change_password';
        $ins = $db->prepare('INSERT INTO users (' . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')');
        $db->beginTransaction();
        try {
            foreach ($toInsert as $u) {
                if ($u['existing_id']) {
                    $sets = ['password_hash = ?']; $v = [password_hash($u['password'], PASSWORD_BCRYPT, ['cost' => 10])];
                    if ($hasMcp) { $sets[] = 'must_change_password = ?'; $v[] = $u['must_change_password']; }
                    if ($u['officer_id'] !== null) {
                        array_push($sets, 'officer_id = ?', 'display_name = ?', 'init = ?', 'job_title = ?', 'group_name = ?');
                        array_push($v, $u['officer_id'], $u['display_name'], $u['init'], $u['job_title'], $u['group_name']);
                    }
                    if ($u['role'] !== null) { $sets[] = 'role = ?'; $v[] = $u['role']; }
                    if ($hasEmail && $u['email']) { $sets[] = 'email = ?'; $v[] = $u['email']; }
                    $v[] = $u['existing_id'];
                    $db->prepare('UPDATE users SET ' . implode(', ', $sets) . ', active = 1 WHERE id = ?')->execute($v);
                    sec_session_revoke_user($db, $u['existing_id'], (int)$actor['id'], 'ตั้งรหัสผ่านใหม่จากการนำเข้า');
                    continue;
                }
                $v = [$u['username'], password_hash($u['password'], PASSWORD_BCRYPT, ['cost' => 10]), $u['display_name'], $u['role'],
                      $u['init'], $u['job_title'], $u['group_name'], $u['officer_id'], $u['can_manage_users']];
                if ($hasEmail) $v[] = $u['email'];
                if ($hasMcp)   $v[] = $u['must_change_password'];
                $ins->execute($v);
            }
            $db->commit();
        } catch (Throwable $e) {
            $db->rollBack();
            err('นำเข้าไม่สำเร็จ: ' . $e->getMessage(), 500);
        }
        audit('user_import_csv', null, "นำเข้าผู้ใช้จาก " . ($_FILES['file']['name'] ?? 'CSV') . ": สร้าง {$summary['create']} อัปเดต {$summary['update']}");
        foreach ($results as &$x) {
            if ($x['status'] === 'create') $x['message'] = 'สร้างบัญชีแล้ว';
            if ($x['status'] === 'update') $x['message'] = 'ตั้งรหัสผ่านใหม่และอัปเดตแล้ว';
        }
        unset($x);
    }

    json_out(['dry_run' => $dryRun, 'summary' => $summary, 'rows' => $results, 'must_change_supported' => $hasMcp]);
}

err('Method not allowed', 405);
