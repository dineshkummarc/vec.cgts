<?php
/**
 * api/security.php — ความปลอดภัยบัญชี
 *
 * ของตัวเอง (ทุกคน):
 *   GET    ?action=status                       สถานะ 2FA + เซสชันที่ใช้งานอยู่
 *   POST   ?action=revoke        {id}           ระงับเซสชัน (ออกจากระบบอุปกรณ์นั้น)
 *   POST   ?action=revoke_others                ออกจากระบบทุกอุปกรณ์ยกเว้นเครื่องนี้
 *   POST   ?action=2fa_setup     {password}     สร้าง secret ใหม่ (ยังไม่เปิดใช้) → otpauth URI
 *   POST   ?action=2fa_enable    {code}         ยืนยันรหัสจากแอป → เปิด 2FA + รหัสสำรอง
 *   POST   ?action=2fa_disable   {password, code}
 *   POST   ?action=2fa_recovery  {code}         สร้างรหัสสำรองชุดใหม่
 *   POST   ?action=max_sessions  {value|null}   จำกัดจำนวนอุปกรณ์ของตัวเอง (ไม่เกินค่าที่ Admin กำหนด)
 *
 * Admin:
 *   GET    ?action=status&user_id=
 *   POST   ?action=revoke        {id, user_id}
 *   POST   ?action=revoke_all    {user_id}      ระงับทุกเซสชันของผู้ใช้ (บังคับออกจากระบบทุกอุปกรณ์)
 *   POST   ?action=2fa_reset     {user_id}      ปิด 2FA ให้ผู้ใช้ที่ทำโทรศัพท์หาย
 */
require_once __DIR__ . '/_common.php';

$actor  = require_auth();
$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$b      = $method === 'POST' ? (json_decode(file_get_contents('php://input'), true) ?? []) : [];

// ระหว่างสวมสิทธิ์ ห้ามแก้ความปลอดภัยของบัญชีที่สวม
if (!empty($_SESSION['impersonator_id']) && $method === 'POST') err('ไม่สามารถจัดการความปลอดภัยระหว่างสวมสิทธิ์', 403);

$me      = (int)$actor['id'];
$isAdmin = $actor['role'] === 'admin';

/** ผู้ใช้เป้าหมาย: ตัวเอง หรือคนอื่น (admin เท่านั้น) */
function target_user(PDO $db, $requested, int $me, bool $isAdmin): array
{
    $uid = $requested !== null && $requested !== '' ? (int)$requested : $me;
    if ($uid !== $me && !$isAdmin) err('Forbidden', 403);
    $st = $db->prepare('SELECT * FROM users WHERE id = ?');
    $st->execute([$uid]);
    $u = $st->fetch();
    if (!$u) err('ไม่พบผู้ใช้', 404);
    return $u;
}

function require_password(array $u, $password): void
{
    if (!password_verify((string)$password, $u['password_hash'])) err('รหัสผ่านไม่ถูกต้อง', 400);
}

function require_totp(PDO $db, array $u, $code): void
{
    $code = (string)$code;
    $step = sec_totp_verify((string)$u['totp_secret'], $code, isset($u['totp_last_step']) ? (int)$u['totp_last_step'] : null);
    if ($step === null) err('รหัสยืนยันจากแอปไม่ถูกต้อง', 400);
    $db->prepare('UPDATE users SET totp_last_step = ? WHERE id = ?')->execute([$step, $u['id']]);
}

/* ---------- สถานะ ---------- */
if ($method === 'GET' && $action === 'status') {
    $u = target_user($db, $_GET['user_id'] ?? null, $me, $isAdmin);
    json_out([
        'user_id'        => (int)$u['id'],
        'username'       => $u['username'],
        'display_name'   => $u['display_name'],
        'totp_enabled'   => !empty($u['totp_enabled']),
        'recovery_left'  => sec_recovery_count($u['totp_recovery'] ?? null),
        'sessions'       => sec_session_list($db, (int)$u['id']),
        'supported'      => array_key_exists('totp_enabled', $u),
        'max_sessions'   => sec_max_sessions_user($db, (int)$u['id']),
    ]);
}

if ($method !== 'POST') err('Method not allowed', 405);

/* ---------- เซสชัน ---------- */
if ($action === 'revoke') {
    $u   = target_user($db, $b['user_id'] ?? null, $me, $isAdmin);
    $sid = (int)($b['id'] ?? 0);
    $own = $db->prepare('SELECT user_id FROM user_sessions WHERE id = ?');
    $own->execute([$sid]);
    if ((int)$own->fetchColumn() !== (int)$u['id']) err('ไม่พบเซสชัน', 404);
    $byAdmin = (int)$u['id'] !== $me;
    sec_session_revoke_one($db, $sid, $me, $byAdmin ? 'ระงับโดยผู้ดูแลระบบ' : 'ระงับโดยเจ้าของบัญชี');
    audit('session_revoke', (string)$u['id'], "session={$sid}");
    json_out(['ok' => true, 'sessions' => sec_session_list($db, (int)$u['id'])]);
}

if ($action === 'revoke_others') {
    $n = sec_session_revoke_user($db, $me, $me, 'ระงับโดยเจ้าของบัญชี', sec_session_current_id());
    audit('session_revoke_others', (string)$me, "ระงับ {$n} เซสชัน");
    json_out(['ok' => true, 'revoked' => $n, 'sessions' => sec_session_list($db, $me)]);
}

if ($action === 'revoke_all') {
    if (!$isAdmin) err('Forbidden', 403);
    $u = target_user($db, $b['user_id'] ?? null, $me, true);
    if ((int)$u['id'] === $me) err('ใช้ "ออกจากระบบอุปกรณ์อื่น" สำหรับบัญชีตัวเอง');
    $n = sec_session_revoke_user($db, (int)$u['id'], $me, 'ระงับโดยผู้ดูแลระบบ');
    audit('session_revoke_all', (string)$u['id'], "ระงับ {$n} เซสชัน");
    json_out(['ok' => true, 'revoked' => $n, 'sessions' => []]);
}

if ($action === 'max_sessions') {
    $sys = sec_max_sessions_system($db);
    $v   = $b['value'] ?? null;
    if ($v === null || $v === '') {
        $v = null;
    } else {
        $v = (int)$v;
        if ($v < 1 || $v > $sys) err("กำหนดได้ 1–{$sys} อุปกรณ์");
    }
    try { $db->prepare('UPDATE users SET max_sessions = ? WHERE id = ?')->execute([$v, $me]); }
    catch (Throwable) { err('ฐานข้อมูลยังไม่รองรับ — กรุณาอัปเดตโครงสร้างฐานข้อมูลที่หน้าตั้งค่าระบบ', 409); }
    $n = sec_session_enforce_limit($db, $me, (int)sec_session_current_id());
    audit('session_limit', (string)$me, $v === null ? 'ตามค่าระบบ' : "{$v} อุปกรณ์");
    json_out(['ok' => true, 'revoked' => $n, 'max_sessions' => sec_max_sessions_user($db, $me), 'sessions' => sec_session_list($db, $me)]);
}

/* ---------- 2FA ---------- */
if ($action === '2fa_setup') {
    $u = target_user($db, null, $me, $isAdmin);
    if (!array_key_exists('totp_enabled', $u)) err('ฐานข้อมูลยังไม่รองรับ 2FA — กรุณาอัปเดตโครงสร้างฐานข้อมูลที่หน้าตั้งค่าระบบ', 409);
    if (!empty($u['totp_enabled'])) err('เปิดใช้ 2FA อยู่แล้ว');
    require_password($u, $b['password'] ?? '');
    $secret = sec_totp_new_secret();
    $_SESSION['totp_pending'] = ['secret' => $secret, 'at' => time()];
    json_out(['secret' => $secret, 'uri' => sec_totp_uri($secret, $u['username'])]);
}

if ($action === '2fa_enable') {
    $u = target_user($db, null, $me, $isAdmin);
    $p = $_SESSION['totp_pending'] ?? null;
    if (!$p || time() - (int)$p['at'] > 900) err('หมดเวลาตั้งค่า — กรุณาเริ่มใหม่');
    $step = sec_totp_verify($p['secret'], (string)($b['code'] ?? ''));
    if ($step === null) err('รหัสไม่ถูกต้อง — ตรวจสอบเวลาในโทรศัพท์ให้ตรง แล้วกรอกรหัสล่าสุด', 400);
    [$plain, $json] = sec_recovery_generate();
    $db->prepare('UPDATE users SET totp_secret = ?, totp_enabled = 1, totp_recovery = ?, totp_last_step = ? WHERE id = ?')
       ->execute([$p['secret'], $json, $step, $me]);
    unset($_SESSION['totp_pending']);
    // เปิด 2FA แล้ว → ออกจากระบบอุปกรณ์อื่น (ต้องยืนยัน 2 ขั้นตอนใหม่)
    sec_session_revoke_user($db, $me, $me, 'เปิดใช้ 2FA', sec_session_current_id());
    audit('2fa_enable', (string)$me);
    json_out(['ok' => true, 'recovery_codes' => $plain]);
}

if ($action === '2fa_disable') {
    $u = target_user($db, null, $me, $isAdmin);
    if (empty($u['totp_enabled'])) err('ยังไม่ได้เปิดใช้ 2FA');
    require_password($u, $b['password'] ?? '');
    require_totp($db, $u, $b['code'] ?? '');
    $db->prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_recovery = NULL, totp_last_step = NULL WHERE id = ?')->execute([$me]);
    audit('2fa_disable', (string)$me);
    json_out(['ok' => true]);
}

if ($action === '2fa_recovery') {
    $u = target_user($db, null, $me, $isAdmin);
    if (empty($u['totp_enabled'])) err('ยังไม่ได้เปิดใช้ 2FA');
    require_totp($db, $u, $b['code'] ?? '');
    [$plain, $json] = sec_recovery_generate();
    $db->prepare('UPDATE users SET totp_recovery = ? WHERE id = ?')->execute([$json, $me]);
    audit('2fa_recovery_regen', (string)$me);
    json_out(['ok' => true, 'recovery_codes' => $plain]);
}

if ($action === '2fa_reset') {
    if (!$isAdmin) err('Forbidden', 403);
    $u = target_user($db, $b['user_id'] ?? null, $me, true);
    if ((int)$u['id'] === $me) err('ปิด 2FA ของตัวเองได้ที่ "ความปลอดภัยบัญชี"');
    $db->prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0, totp_recovery = NULL, totp_last_step = NULL WHERE id = ?')->execute([$u['id']]);
    $n = sec_session_revoke_user($db, (int)$u['id'], $me, 'รีเซ็ต 2FA โดยผู้ดูแลระบบ');
    audit('2fa_reset', (string)$u['id'], "ระงับ {$n} เซสชัน");
    json_out(['ok' => true]);
}

err('ไม่รู้จักคำสั่ง', 400);
