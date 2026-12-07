<?php
require_once __DIR__ . '/_common.php';

$method = $_SERVER['REQUEST_METHOD'];

// GET /api/auth.php — ดึงข้อมูลผู้ใช้ปัจจุบัน
if ($method === 'GET') {
    if (empty($_SESSION['user_id'])) {
        json_out(null);
    }
    $db = getDB();
    if (!sec_session_check($db)) { $_SESSION = []; session_destroy(); json_out(null); }
    $stmt = $db->prepare('SELECT id, username, display_name, role, group_name, init, can_manage_users, avatar_path FROM users WHERE id = ? AND active = 1');
    $stmt->execute([$_SESSION['user_id']]);
    $user = $stmt->fetch();
    if (!$user) { json_out(null); }
    $roles = getRoleCandidates($db, (int)$user['id'], $user['role'], $user['group_name']);
    $active = (!empty($_SESSION['active_role']) && in_array($_SESSION['active_role'], $roles, true))
        ? $_SESSION['active_role'] : $roles[0];
    $user['role']  = $active;
    $user['roles'] = $roles;
    $user['leader_groups'] = getLeaderGroups($db, (int)$user['id']);
    $user['member_groups'] = user_member_groups($db, (int)$user['id']);
    $user['delegated_from'] = hs_delegators($db, (int)$user['id']);
    $user['can_delegate']   = hs_can_delegate($db, (int)$user['id']);
    $_SESSION['role']  = $active;
    $_SESSION['roles'] = $roles;
    $user['can_manage_users']  = (bool)($user['can_manage_users'] ?? false);
    $user['is_impersonating']  = !empty($_SESSION['impersonator_id']);
    $user['must_change_password'] = !$user['is_impersonating'] && userMustChangePassword($db, (int)$user['id']);
    $_SESSION['must_change_password'] = $user['must_change_password'];
    if ($user['is_impersonating']) {
        $user['impersonator_id']   = (int)$_SESSION['impersonator_id'];
        $user['impersonator_name'] = $_SESSION['impersonator_name'] ?? '';
    }
    json_out($user);
}

// POST /api/auth.php?action=switch_role — สลับบทบาทที่ใช้งาน (สำหรับผู้ที่มีหลายบทบาท)
if ($method === 'POST' && ($_GET['action'] ?? '') === 'switch_role') {
    require_auth();
    $b = json_decode(file_get_contents('php://input'), true) ?? [];
    $want = trim($b['role'] ?? '');
    $db = getDB();
    $u = $db->prepare('SELECT id, role, group_name FROM users WHERE id = ? AND active = 1');
    $u->execute([$_SESSION['user_id']]);
    $u = $u->fetch();
    if (!$u) err('ไม่พบผู้ใช้', 404);
    $roles = getRoleCandidates($db, (int)$u['id'], $u['role'], $u['group_name']);
    if (!in_array($want, $roles, true)) err('ไม่มีสิทธิ์ใช้บทบาทนี้', 403);
    $_SESSION['active_role'] = $want;
    $_SESSION['role']        = $want;
    audit('switch_role', null, "role={$want}");
    json_out(['ok' => true, 'role' => $want, 'roles' => $roles]);
}

/** ตั้งค่า session หลังยืนยันตัวตนครบ แล้วส่งข้อมูลผู้ใช้กลับ */
function auth_complete_login(PDO $db, array $user, string $how): never
{
    $roles         = getRoleCandidates($db, (int)$user['id'], $user['role'], $user['group_name']);
    $effectiveRole = $roles[0];

    session_regenerate_id(true);
    $_SESSION = [];
    $_SESSION['user_id']          = $user['id'];
    $_SESSION['role']             = $effectiveRole;
    $_SESSION['roles']            = $roles;
    $_SESSION['can_manage_users'] = (bool)$user['can_manage_users'];
    $mustChange = userMustChangePassword($db, (int)$user['id']);
    $_SESSION['must_change_password'] = $mustChange;
    sec_session_create($db, (int)$user['id']);
    sec_login_record($db, $user['username'], true);

    audit('login', null, 'เข้าสู่ระบบสำเร็จ' . ($how ? " ({$how})" : ''));

    json_out([
        'id'           => $user['id'],
        'username'     => $user['username'],
        'display_name' => $user['display_name'],
        'role'         => $effectiveRole,
        'roles'        => $roles,
        'leader_groups'=> getLeaderGroups($db, (int)$user['id']),
        'member_groups'=> user_member_groups($db, (int)$user['id']),
        'delegated_from'=> hs_delegators($db, (int)$user['id']),
        'can_delegate' => hs_can_delegate($db, (int)$user['id']),
        'can_manage_users'=> (bool)$user['can_manage_users'],
        'init'         => $user['init'],
        'avatar_path'  => $user['avatar_path'],
        'must_change_password' => $mustChange,
    ]);
}

function auth_wait_msg(int $sec): string
{
    return 'พยายามเข้าสู่ระบบผิดหลายครั้ง — กรุณารอ ' . max(1, (int)ceil($sec / 60)) . ' นาที แล้วลองใหม่';
}

// POST /api/auth.php?action=verify_2fa — ขั้นที่ 2: ยืนยันรหัสจากแอป Authenticator หรือรหัสสำรอง
if ($method === 'POST' && ($_GET['action'] ?? '') === 'verify_2fa') {
    $p = $_SESSION['pending_2fa'] ?? null;
    if (!$p || time() - (int)$p['at'] > 300) {
        unset($_SESSION['pending_2fa']);
        err('หมดเวลายืนยันตัวตน — กรุณาเข้าสู่ระบบใหม่', 401);
    }
    $db = getDB();
    $st = $db->prepare('SELECT * FROM users WHERE id = ? AND active = 1');
    $st->execute([$p['uid']]);
    $user = $st->fetch();
    if (!$user || empty($user['totp_enabled']) || empty($user['totp_secret'])) {
        unset($_SESSION['pending_2fa']);
        err('ไม่พบผู้ใช้ — กรุณาเข้าสู่ระบบใหม่', 401);
    }
    if ($wait = sec_login_blocked($db, $user['username'])) {
        unset($_SESSION['pending_2fa']);
        err(auth_wait_msg($wait), 429);
    }

    $b    = json_decode(file_get_contents('php://input'), true) ?? [];
    $code = trim((string)($b['code'] ?? ''));
    $last = isset($user['totp_last_step']) ? (int)$user['totp_last_step'] : null;

    if (($step = sec_totp_verify($user['totp_secret'], $code, $last)) !== null) {
        $db->prepare('UPDATE users SET totp_last_step = ? WHERE id = ?')->execute([$step, $user['id']]);
        auth_complete_login($db, $user, '2FA');
    }
    if (($left = sec_recovery_use($user['totp_recovery'] ?? null, $code)) !== null) {
        $db->prepare('UPDATE users SET totp_recovery = ? WHERE id = ?')->execute([$left, $user['id']]);
        audit('2fa_recovery_used', (string)$user['id'], 'เหลือรหัสสำรอง ' . sec_recovery_count($left) . ' รหัส');
        auth_complete_login($db, $user, '2FA รหัสสำรอง');
    }

    sec_login_record($db, $user['username'], false);
    $_SESSION['pending_2fa']['tries'] = (int)($p['tries'] ?? 0) + 1;
    if ($_SESSION['pending_2fa']['tries'] >= 5) {
        unset($_SESSION['pending_2fa']);
        err('รหัสยืนยันไม่ถูกต้องหลายครั้ง — กรุณาเข้าสู่ระบบใหม่', 401);
    }
    err('รหัสยืนยันไม่ถูกต้อง', 400);
}

// POST /api/auth.php — เข้าสู่ระบบ (ขั้นที่ 1: ชื่อผู้ใช้ + รหัสผ่าน)
if ($method === 'POST' && !isset($_GET['action'])) {
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $username = trim($body['username'] ?? '');
    $password = $body['password'] ?? '';

    if ($username === '' || $password === '') {
        err('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
    }

    $db = getDB();
    if ($wait = sec_login_blocked($db, $username)) {
        err(auth_wait_msg($wait), 429);
    }

    $stmt = $db->prepare('SELECT * FROM users WHERE username = ? AND active = 1');
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        sec_login_record($db, $username, false);
        err('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 401);
    }

    if (!empty($user['totp_enabled']) && !empty($user['totp_secret'])) {
        // ยังไม่ให้เข้าสู่ระบบ — รอรหัส 2FA
        session_regenerate_id(true);
        $_SESSION = ['pending_2fa' => ['uid' => (int)$user['id'], 'at' => time(), 'tries' => 0]];
        json_out(['require_2fa' => true, 'display_name' => $user['display_name']]);
    }

    auth_complete_login($db, $user, '');
}

// PATCH /api/auth.php — แก้ไขโปรไฟล์ของตัวเอง (ชื่อแสดง / ตัวย่อ / รหัสผ่าน)
if ($method === 'PATCH') {
    $actor = require_auth();
    $b = json_decode(file_get_contents('php://input'), true) ?? [];

    $db = getDB();
    $sets = []; $vals = [];

    if (array_key_exists('display_name', $b)) {
        $name = trim($b['display_name']);
        if ($name === '') err('กรุณาระบุชื่อแสดง');
        $sets[] = 'display_name = ?'; $vals[] = $name;
    }
    if (array_key_exists('init', $b)) {
        $sets[] = 'init = ?'; $vals[] = trim($b['init']) ?: null;
    }

    if (!empty($b['new_password'])) {
        $cur = $db->prepare('SELECT password_hash FROM users WHERE id = ?');
        $cur->execute([$actor['id']]);
        $hash = $cur->fetchColumn();
        if (!$hash || !password_verify($b['current_password'] ?? '', $hash)) {
            err('รหัสผ่านปัจจุบันไม่ถูกต้อง');
        }
        if (strlen($b['new_password']) < 6) err('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
        if (password_verify($b['new_password'], $hash)) err('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม');
        $sets[] = 'password_hash = ?';
        $vals[] = password_hash($b['new_password'], PASSWORD_BCRYPT, ['cost' => 12]);
        $passwordChanged = true;
    }

    if (empty($sets)) err('ไม่มีข้อมูลที่จะแก้ไข');

    $vals[] = $actor['id'];
    $db->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($vals);
    audit('profile_update', (string)$actor['id']);
    if (!empty($passwordChanged)) {
        try { $db->prepare('UPDATE users SET must_change_password = 0 WHERE id = ?')->execute([$actor['id']]); } catch (Throwable) {}
        $_SESSION['must_change_password'] = false;
        // เปลี่ยนรหัสผ่านแล้ว → ออกจากระบบอุปกรณ์อื่นทั้งหมด
        sec_session_revoke_user($db, (int)$actor['id'], (int)$actor['id'], 'เปลี่ยนรหัสผ่าน', sec_session_current_id());
    }

    $row = $db->prepare('SELECT id, username, display_name, role, init, avatar_path FROM users WHERE id = ?');
    $row->execute([$actor['id']]);
    json_out($row->fetch());
}

// DELETE /api/auth.php — ออกจากระบบ
if ($method === 'DELETE') {
    audit('logout');
    if (!empty($_SESSION['sess_token'])) {
        try {
            getDB()->prepare("UPDATE user_sessions SET revoked_at = NOW(), revoke_reason = 'ออกจากระบบ' WHERE token_hash = ? AND revoked_at IS NULL")
                   ->execute([hash('sha256', $_SESSION['sess_token'])]);
        } catch (Throwable) {}
    }
    $_SESSION = [];
    session_destroy();
    json_out(['ok' => true]);
}

err('Method not allowed', 405);
