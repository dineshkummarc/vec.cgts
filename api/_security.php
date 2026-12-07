<?php
/**
 * _security.php — ฟังก์ชันความปลอดภัย (ไม่มี output) ใช้ทั้ง index.php และ api/_common.php
 *   - เซสชัน: บันทึกทุกการเข้าสู่ระบบใน user_sessions และตรวจทุก request → ระงับระยะไกลได้
 *   - TOTP (RFC 6238) สำหรับ Google Authenticator / Microsoft Authenticator ฯลฯ
 *   - รหัสสำรอง 2FA
 *   - จำกัดการเดาpassword (login_attempts)
 */

const SEC_SEEN_INTERVAL   = 60;   // อัปเดต last_seen ไม่บ่อยกว่าทุก 60 วินาที
const SEC_MAX_FAIL_USER   = 5;    // ผิดได้กี่ครั้งto  username ใน SEC_FAIL_WINDOW
const SEC_MAX_FAIL_IP     = 20;   // ผิดได้กี่ครั้งto  IP ใน SEC_FAIL_WINDOW
const SEC_FAIL_WINDOW     = 900;  // 15 นาที
const SEC_DEFAULT_MAX_SESSIONS = 3;
const SEC_MAX_SESSIONS_CAP     = 20;
const SEC_TOTP_ISSUER     = 'VEC-CGTS';

function sec_client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

/* ================================================================
   เซสชัน
   ================================================================ */

/** สร้างเซสชันใหม่หลังเข้าสู่ระบบสำเร็จ */
function sec_session_create(PDO $db, int $userId): void
{
    $token = bin2hex(random_bytes(32));
    $_SESSION['sess_token'] = $token;
    $_SESSION['sess_seen']  = time();
    try {
        $db->prepare('INSERT INTO user_sessions (user_id, token_hash, ip, user_agent) VALUES (?,?,?,?)')
           ->execute([$userId, hash('sha256', $token), sec_client_ip(), mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255)]);
        $_SESSION['sess_id'] = (int)$db->lastInsertId();
        sec_session_enforce_limit($db, $userId, $_SESSION['sess_id']);
    } catch (Throwable) {} // ยังไม่มีตาราง (migration ยังไม่รัน) — ข้าม
}

/** จำนวนอุปกรณ์สูงสุดที่ Admin กำหนด (app_settings.max_sessions, ค่าเริ่มต้น 3) */
function sec_max_sessions_system(PDO $db): int
{
    try {
        $v = $db->query("SELECT `value` FROM app_settings WHERE `key` = 'max_sessions'")->fetchColumn();
    } catch (Throwable) { $v = false; }
    $n = ($v === false || $v === null || $v === '') ? SEC_DEFAULT_MAX_SESSIONS : (int)$v;
    return max(1, min(SEC_MAX_SESSIONS_CAP, $n));
}

/** ค่าที่ผู้ใช้ตั้งเอง (null = ตามค่าระบบ) และค่าที่มีผลจริง (ไม่เกินค่าระบบ) */
function sec_max_sessions_user(PDO $db, int $userId): array
{
    $sys = sec_max_sessions_system($db);
    try {
        $st = $db->prepare('SELECT max_sessions FROM users WHERE id = ?');
        $st->execute([$userId]);
        $u = $st->fetchColumn();
    } catch (Throwable) { $u = null; }
    $own = ($u === null || $u === false) ? null : (int)$u;
    return ['system' => $sys, 'own' => $own, 'effective' => $own ? min($own, $sys) : $sys];
}

/** เกินจำนวนอุปกรณ์ → ระงับเซสชันที่ใช้งานล่าสุดนานที่สุดออก (เก็บเซสชันใหม่ไว้เสมอ) */
function sec_session_enforce_limit(PDO $db, int $userId, int $keepId = 0): int
{
    $limit = sec_max_sessions_user($db, $userId)['effective'];
    $st = $db->prepare('SELECT id FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL AND id <> ? ORDER BY last_seen DESC, id DESC');
    $st->execute([$userId, $keepId]);
    $others = $st->fetchAll(PDO::FETCH_COLUMN);
    $over   = array_slice($others, max(0, $limit - ($keepId ? 1 : 0)));
    foreach ($over as $sid) sec_session_revoke_one($db, (int)$sid, $userId, 'เกินจำนวนอุปกรณ์สูงสุด');
    return count($over);
}

/** id ของบัญชีที่เข้าสู่ระบบจริง (กรณีสวมสิทธิ์ = admin เดิม) */
function sec_session_owner(): int
{
    return (int)($_SESSION['impersonator_id'] ?? $_SESSION['user_id'] ?? 0);
}

/**
 * ตรวจว่าเซสชันปัจจุบันยังใช้ได้: ไม่ถูกระงับ และบัญชียังเปิดใช้งาน
 * เซสชันเก่าที่เข้าสู่ระบบก่อนมีระบบนี้ (ไม่มี sess_token) จะถูกลงทะเบียนให้อัตโนมัติ
 */
function sec_session_check(PDO $db): bool
{
    if (empty($_SESSION['user_id'])) return false;
    $owner = sec_session_owner();
    try {
        if (empty($_SESSION['sess_token'])) {
            $act = $db->prepare('SELECT active FROM users WHERE id = ?');
            $act->execute([$owner]);
            if (!(int)$act->fetchColumn()) return false;
            sec_session_create($db, $owner);
            return true;
        }
        $st = $db->prepare('SELECT s.id, s.user_id, s.revoked_at, u.active
                              FROM user_sessions s JOIN users u ON u.id = s.user_id
                             WHERE s.token_hash = ?');
        $st->execute([hash('sha256', $_SESSION['sess_token'])]);
        $row = $st->fetch();
        if (!$row || $row['revoked_at'] !== null || !(int)$row['active'] || (int)$row['user_id'] !== $owner) return false;
        $_SESSION['sess_id'] = (int)$row['id'];
        if (time() - (int)($_SESSION['sess_seen'] ?? 0) >= SEC_SEEN_INTERVAL) {
            $db->prepare('UPDATE user_sessions SET last_seen = NOW(), ip = ? WHERE id = ?')->execute([sec_client_ip(), $row['id']]);
            $_SESSION['sess_seen'] = time();
        }
        return true;
    } catch (Throwable) {
        return true; // ตารางยังไม่มี — ไม่บล็อกการใช้งาน
    }
}

function sec_session_current_id(): ?int
{
    return isset($_SESSION['sess_id']) ? (int)$_SESSION['sess_id'] : null;
}

/** ระงับเซสชัน: ทั้งหมดของผู้ใช้ (ยกเว้น $exceptId) — คืนจำนวนที่ระงับ */
function sec_session_revoke_user(PDO $db, int $userId, ?int $byUser, string $reason, ?int $exceptId = null): int
{
    try {
        $sql = 'UPDATE user_sessions SET revoked_at = NOW(), revoked_by = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL';
        $args = [$byUser, $reason, $userId];
        if ($exceptId) { $sql .= ' AND id <> ?'; $args[] = $exceptId; }
        $st = $db->prepare($sql);
        $st->execute($args);
        return $st->rowCount();
    } catch (Throwable) { return 0; }
}

function sec_session_revoke_one(PDO $db, int $sessionId, ?int $byUser, string $reason): bool
{
    try {
        $st = $db->prepare('UPDATE user_sessions SET revoked_at = NOW(), revoked_by = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL');
        $st->execute([$byUser, $reason, $sessionId]);
        return $st->rowCount() > 0;
    } catch (Throwable) { return false; }
}

/** รายการเซสชันที่ยังใช้งาน (30 วันล่าสุด) */
function sec_session_list(PDO $db, int $userId): array
{
    try {
        $st = $db->prepare('SELECT id, ip, user_agent, created_at, last_seen FROM user_sessions
                             WHERE user_id = ? AND revoked_at IS NULL AND last_seen > NOW() - INTERVAL 30 DAY
                             ORDER BY last_seen DESC');
        $st->execute([$userId]);
        $cur = sec_session_current_id();
        return array_map(fn($r) => $r + ['current' => (int)$r['id'] === $cur], $st->fetchAll());
    } catch (Throwable) { return []; }
}

/* ================================================================
   จำกัดการเดาpassword
   ================================================================ */

/** คืนจำนวนวินาทีที่ต้องรอ (0 = ไม่ถูกจำกัด) */
function sec_login_blocked(PDO $db, string $username): int
{
    try {
        $st = $db->prepare('SELECT COUNT(*), MIN(attempted_at) FROM login_attempts
                             WHERE username = ? AND success = 0 AND attempted_at > NOW() - INTERVAL ' . SEC_FAIL_WINDOW . ' SECOND');
        $st->execute([strtolower($username)]);
        [$nUser, $firstUser] = $st->fetch(PDO::FETCH_NUM);
        $st = $db->prepare('SELECT COUNT(*), MIN(attempted_at) FROM login_attempts
                             WHERE ip = ? AND success = 0 AND attempted_at > NOW() - INTERVAL ' . SEC_FAIL_WINDOW . ' SECOND');
        $st->execute([sec_client_ip()]);
        [$nIp, $firstIp] = $st->fetch(PDO::FETCH_NUM);
        $first = null;
        if ((int)$nUser >= SEC_MAX_FAIL_USER) $first = $firstUser;
        if ((int)$nIp >= SEC_MAX_FAIL_IP)     $first = $first ? min($first, $firstIp) : $firstIp;
        if (!$first) return 0;
        return max(1, SEC_FAIL_WINDOW - (time() - strtotime($first)));
    } catch (Throwable) { return 0; }
}

function sec_login_record(PDO $db, string $username, bool $success): void
{
    try {
        $db->prepare('INSERT INTO login_attempts (username, ip, success) VALUES (?,?,?)')
           ->execute([strtolower($username), sec_client_ip(), $success ? 1 : 0]);
        if ($success) {
            // สำเร็จแล้วล้างความผิดพลาดของ username นี้
            $db->prepare('DELETE FROM login_attempts WHERE username = ? AND success = 0')->execute([strtolower($username)]);
        }
        if (random_int(1, 50) === 1) $db->exec('DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL 30 DAY');
    } catch (Throwable) {}
}

/* ================================================================
   TOTP (RFC 6238 — SHA1, 6 หลัก, 30 วินาที)
   ================================================================ */

function sec_base32_encode(string $bin): string
{
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    $out = '';
    foreach (str_split($bits, 5) as $chunk) $out .= $alpha[bindec(str_pad($chunk, 5, '0'))];
    return $out;
}

function sec_base32_decode(string $b32): string
{
    $alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $b32 = strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $b32));
    $bits = '';
    foreach (str_split($b32) as $c) {
        $v = strpos($alpha, $c);
        if ($v === false) continue;
        $bits .= str_pad(decbin($v), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $out .= chr(bindec($byte));
    return $out;
}

function sec_totp_new_secret(): string
{
    return sec_base32_encode(random_bytes(20)); // 160 bit → 32 ตัวอักษร
}

function sec_totp_code(string $secret, int $step): string
{
    $key  = sec_base32_decode($secret);
    $msg  = pack('N*', 0) . pack('N*', $step);
    $hash = hash_hmac('sha1', $msg, $key, true);
    $off  = ord($hash[19]) & 0x0f;
    $num  = ((ord($hash[$off]) & 0x7f) << 24) | (ord($hash[$off + 1]) << 16) | (ord($hash[$off + 2]) << 8) | ord($hash[$off + 3]);
    return str_pad((string)($num % 1000000), 6, '0', STR_PAD_LEFT);
}

/**
 * ตรวจรหัส 6 หลัก (ยอมคลาดเคลื่อน ±1 ช่วง = ±30 วินาที)
 * คืน time-step ที่ตรง หรือ null — รหัสที่ step <= $lastStep จะถูกปฏิเสธ (กันใช้ซ้ำ)
 */
function sec_totp_verify(string $secret, string $code, ?int $lastStep = null, ?int $now = null): ?int
{
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6) return null;
    $cur = intdiv($now ?? time(), 30);
    for ($d = -1; $d <= 1; $d++) {
        $step = $cur + $d;
        if ($lastStep !== null && $step <= $lastStep) continue;
        if (hash_equals(sec_totp_code($secret, $step), $code)) return $step;
    }
    return null;
}

function sec_totp_uri(string $secret, string $account): string
{
    $label = rawurlencode(SEC_TOTP_ISSUER . ':' . $account);
    return "otpauth://totp/{$label}?secret={$secret}&issuer=" . rawurlencode(SEC_TOTP_ISSUER) . '&algorithm=SHA1&digits=6&period=30';
}

/* ================================================================
   รหัสสำรอง (ใช้ได้ครั้งละหนึ่งรหัส เมื่อไม่มีโทรศัพท์)
   ================================================================ */

/** คืน [plain[], json ของ hash] */
function sec_recovery_generate(int $n = 8): array
{
    $alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
    $plain = []; $hashes = [];
    for ($i = 0; $i < $n; $i++) {
        $c = '';
        for ($j = 0; $j < 8; $j++) $c .= $alpha[random_int(0, strlen($alpha) - 1)];
        $c = substr($c, 0, 4) . '-' . substr($c, 4);
        $plain[]  = $c;
        $hashes[] = password_hash($c, PASSWORD_BCRYPT, ['cost' => 10]);
    }
    return [$plain, json_encode($hashes)];
}

/** ใช้รหัสสำรอง: คืน json ใหม่ (ตัดรหัสที่ใช้แล้วออก) หรือ null ถ้าไม่ตรง */
function sec_recovery_use(?string $json, string $code): ?string
{
    $code = strtolower(trim($code));
    if (!preg_match('/^[a-z0-9]{4}-?[a-z0-9]{4}$/', $code)) return null;
    if (strlen($code) === 8) $code = substr($code, 0, 4) . '-' . substr($code, 4);
    $list = json_decode((string)$json, true) ?: [];
    foreach ($list as $i => $h) {
        if (password_verify($code, $h)) {
            array_splice($list, $i, 1);
            return json_encode(array_values($list));
        }
    }
    return null;
}

function sec_recovery_count(?string $json): int
{
    return count(json_decode((string)$json, true) ?: []);
}

/**
 * กลุ่มงานที่ผู้ใช้สังกัด (ใช้แสดงในเมนูผู้ใช้) — [{name, leader}]
 * อยู่ในไฟล์นี้เพราะทั้ง index.php และ API โหลดไฟล์นี้ (index.php ไม่ได้โหลด _common.php)
 * ลำดับแหล่ง: group_members → users.group_name → officers.group_name
 */
function user_member_groups(PDO $db, int $userId): array
{
    $names = [];
    try {
        $st = $db->prepare('SELECT g.name FROM group_members gm JOIN `groups` g ON g.id = gm.group_id WHERE gm.user_id = ? ORDER BY g.name');
        $st->execute([$userId]);
        $names = $st->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable) {}
    if (!$names) {
        try {
            $st = $db->prepare("SELECT COALESCE(NULLIF(TRIM(u.group_name), ''), NULLIF(TRIM(o.group_name), '')) FROM users u LEFT JOIN officers o ON o.id = u.officer_id WHERE u.id = ?");
            $st->execute([$userId]);
            $n = $st->fetchColumn();
            if ($n) $names = [$n];
        } catch (Throwable) {}
    }
    $lead = [];
    try {
        $st = $db->prepare('SELECT name FROM `groups` WHERE leader_id = ?');
        $st->execute([$userId]);
        $lead = $st->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable) {}
    $names = array_values(array_unique(array_merge($names, $lead)));
    return array_map(fn($n) => ['name' => $n, 'leader' => in_array($n, $lead, true)], $names);
}

/* ───────── ผู้ช่วย/ผู้ทำหน้าที่แทนหัวหน้าธุรการ (users.delegate_user_id) ─────────
 * หัวหน้าธุรการมอบหมายผู้ใช้อื่นได้ 1 คน — ผู้นั้นได้บทบาท head_secretary เพิ่มในตัวสลับบทบาท
 * (เกษียนหนังสือ / เสนอมอบหมาย / เก็บsubject ฯลฯ) ตราบที่ผู้มอบยังมีบทบาทหัวหน้าธุรการอยู่
 */

/** SQL เงื่อนไข: ผู้ใช้ alias `u` มีบทบาทหัวหน้าธุรการของตนเอง (ไม่นับที่ได้รับมอบ) */
function hs_own_role_sql(string $u = 'u'): string
{
    return "($u.role = 'head_secretary'
        OR EXISTS(SELECT 1 FROM group_roles gr JOIN `groups` g ON g.id = gr.group_id
                  WHERE g.name = $u.group_name AND gr.role = 'head_secretary')
        OR EXISTS(SELECT 1 FROM `groups` g2 WHERE g2.leader_id = $u.id AND g2.leader_role = 'head_secretary'))";
}

/** หัวหน้าธุรการที่มอบหมายให้ $userId ทำหน้าที่แทน → [{id, display_name}] */
function hs_delegators(PDO $db, int $userId): array
{
    try {
        $s = $db->prepare("SELECT u.id, u.display_name FROM users u
                            WHERE u.delegate_user_id = ? AND u.active = 1 AND u.id <> ? AND " . hs_own_role_sql());
        $s->execute([$userId, $userId]);
        return array_map(fn($r) => ['id' => (int)$r['id'], 'display_name' => $r['display_name']], $s->fetchAll());
    } catch (Throwable) { return []; }
}

/** เติมบทบาท head_secretary (ท้ายรายการ — ไม่เปลี่ยนบทบาทเริ่มต้น) ถ้าได้รับมอบหมาย */
function hs_apply_delegation(PDO $db, int $userId, array $roles): array
{
    if (!in_array('head_secretary', $roles, true) && hs_delegators($db, $userId)) $roles[] = 'head_secretary';
    return $roles;
}

/** ผู้ใช้ทุกคนที่ทำหน้าที่หัวหน้าธุรการ (ตัวจริง + ผู้ทำหน้าที่แทน) — ใช้ส่งแจ้งเตือน */
function hs_user_ids(PDO $db): array
{
    try {
        $own = $db->query("SELECT u.id FROM users u WHERE u.active = 1 AND " . hs_own_role_sql())->fetchAll(PDO::FETCH_COLUMN);
        $del = $db->query("SELECT d.id FROM users u JOIN users d ON d.id = u.delegate_user_id
                            WHERE u.active = 1 AND d.active = 1 AND " . hs_own_role_sql())->fetchAll(PDO::FETCH_COLUMN);
        return array_values(array_unique(array_map('intval', array_merge($own, $del))));
    } catch (Throwable) {
        return array_map('intval', $db->query("SELECT id FROM users WHERE role='head_secretary' AND active=1")->fetchAll(PDO::FETCH_COLUMN));
    }
}

/** ผู้ใช้มีบทบาทหัวหน้าธุรการของตนเอง (จึงมอบหมายผู้ทำหน้าที่แทนได้) */
function hs_can_delegate(PDO $db, int $userId): bool
{
    try {
        $s = $db->prepare("SELECT 1 FROM users u WHERE u.id = ? AND " . hs_own_role_sql());
        $s->execute([$userId]);
        return (bool)$s->fetchColumn();
    } catch (Throwable) { return false; }
}

/* ───────── บทบาทเพิ่มเติม (users.extra_roles) — ผู้ใช้ที่มีหลายบทบาท ───────── */
const USER_ROLE_LIST = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];

/** แปลงค่าที่รับมา (array หรือ "a,b") → array บทบาทที่ถูกต้อง ไม่ซ้ำ */
function user_roles_parse($v): array
{
    $list = is_array($v) ? $v : explode(',', (string)$v);
    $list = array_map(fn($r) => trim((string)$r), $list);
    return array_values(array_unique(array_filter($list, fn($r) => in_array($r, USER_ROLE_LIST, true))));
}

/** บทบาทเพิ่มเติมของผู้ใช้ */
function user_extra_roles(PDO $db, int $userId): array
{
    try {
        $s = $db->prepare('SELECT extra_roles FROM users WHERE id = ?');
        $s->execute([$userId]);
        return user_roles_parse($s->fetchColumn() ?: '');
    } catch (Throwable) { return []; }
}
