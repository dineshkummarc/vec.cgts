<?php
// ใช้ร่วมกันใน API ทุกไฟล์
date_default_timezone_set('Asia/Bangkok');
if (!is_file(__DIR__ . '/../config/db.php')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'ระบบยังไม่ได้ติดตั้ง — กรุณาเปิด install.php', 'not_installed' => true], JSON_UNESCAPED_UNICODE);
    exit;
}
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../config/timezone.php';
cgts_db_tz();
require_once __DIR__ . '/_security.php';
require_once __DIR__ . '/_upload.php';

if (session_status() === PHP_SESSION_NONE) {
    session_name('vec_cgts_sess');
    session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
    session_start();
}

header('Content-Type: application/json; charset=utf-8');

// ป้องกัน PHP error/warning หลุดออกมาปนกับ JSON response (ทำให้ฝั่ง client parse JSON พังทั้งหน้า)
ini_set('display_errors', '0');
ob_start();

function json_out(mixed $data, int $code = 200): never {
    ob_end_clean();
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

set_exception_handler(function (Throwable $e) {
    error_log($e->getMessage());
    json_out(['error' => 'เกิดข้อผิดพลาดที่ระบบ — กรุณาติดto ผู้ดูแลระบบ'], 500);
});

function err(string $msg, int $code = 400): never {
    json_out(['error' => $msg], $code);
}

function require_auth(): array {
    if (empty($_SESSION['user_id'])) {
        err('Unauthorized', 401);
    }
    // เซสชันถูกระงับระยะไกล / บัญชีถูกปิด → ออกจากระบบทันที
    if (!sec_session_check(getDB())) {
        $_SESSION = [];
        session_destroy();
        json_out(['error' => 'เซสชันนี้ถูกระงับหรือบัญชีถูกปิดใช้งาน — กรุณาเข้าสู่ระบบใหม่', 'code' => 'session_revoked'], 401);
    }
    // ต้องเปลี่ยนpasswordก่อนใช้งาน — อนุญาตเฉพาะ api/auth.php (เปลี่ยนรหัส / ออกจากระบบ)
    if (!empty($_SESSION['must_change_password']) && basename($_SERVER['SCRIPT_NAME'] ?? '') !== 'auth.php') {
        json_out(['error' => 'กรุณาเปลี่ยนpasswordก่อนใช้งานระบบ', 'must_change_password' => true], 403);
    }
    // ผู้ทำหน้าที่แทนหัวหน้าธุรการที่ถูกยกเลิกการมอบหมาย → คืนบทบาทเดิมทันที
    if (($_SESSION['role'] ?? '') === 'head_secretary') {
        $db = getDB(); $uid = (int)$_SESSION['user_id'];
        if (!hs_can_delegate($db, $uid) && !hs_delegators($db, $uid)) {
            $u = $db->prepare('SELECT role, group_name FROM users WHERE id = ?');
            $u->execute([$uid]);
            $u = $u->fetch() ?: ['role' => null, 'group_name' => null];
            $roles = getRoleCandidates($db, $uid, $u['role'], $u['group_name']);
            if (!in_array('head_secretary', $roles, true)) {
                $_SESSION['role'] = $roles[0]; $_SESSION['roles'] = $roles; unset($_SESSION['active_role']);
            }
        }
    }
    return ['id' => $_SESSION['user_id'], 'role' => $_SESSION['role']];
}

/** ผู้ใช้ต้องเปลี่ยนpasswordเมื่อเข้าใช้ครั้งแรกหรือไม่ (false ถ้ายังไม่มีคอลัมน์ — ยังไม่รัน migration) */
function userMustChangePassword(PDO $db, int $userId): bool {
    try {
        $s = $db->prepare('SELECT must_change_password FROM users WHERE id = ?');
        $s->execute([$userId]);
        return (bool)$s->fetchColumn();
    } catch (Throwable) { return false; }
}

function require_user_manager(): array {
    $u = require_auth();
    if ($u['role'] !== 'admin' && !is_dir_legal($u['role']) && empty($_SESSION['can_manage_users'])) {
        err('Forbidden', 403);
    }
    return $u;
}

/**
 * เริ่ม SLA step อัตโนมัติ — set started_at=NOW(), ev_status='active' บน case_event ที่ตรง step_key
 * ถ้ายังไม่มี event row สำหรับ step นั้น จะ INSERT ใหม่โดยดึง sla_steps มาประกอบ
 */
function startSlaStep(PDO $db, string $caseId, string $stepKey): void {
    // ลอง UPDATE ก่อน (event มีอยู่แล้ว)
    $upd = $db->prepare(
        "UPDATE case_events SET started_at = COALESCE(started_at, NOW()), ev_status = 'active'
         WHERE case_id = ? AND step_key = ? AND started_at IS NULL"
    );
    $upd->execute([$caseId, $stepKey]);
    if ($upd->rowCount() > 0) return;

    // ถ้ายังไม่มี event row เลย (case เก่าก่อนระบบ SLA) ให้ INSERT
    $sp = $db->prepare("SELECT * FROM sla_steps WHERE step_key = ? AND active = 1");
    $sp->execute([$stepKey]);
    $step = $sp->fetch();
    if (!$step) return;

    $ex = $db->prepare("SELECT id FROM case_events WHERE case_id = ? AND step_key = ?");
    $ex->execute([$caseId, $stepKey]);
    if ($ex->fetch()) return; // มีอยู่แล้ว (started_at ไม่ใช่ NULL) ข้าม

    $db->prepare(
        "INSERT INTO case_events (case_id, title, ev_status, icon, sort_order, step_key, started_at)
         VALUES (?, ?, 'active', 'clock', ?, ?, NOW())"
    )->execute([$caseId, $step['label'], (int)$step['sort_order'], $stepKey]);
}

/** completeSlaStep — ปิดขั้น SLA (set ev_status='done', completed_at=NOW()); สร้าง event ถ้ายังไม่มี */
function completeSlaStep(PDO $db, string $caseId, string $stepKey): void {
    $upd = $db->prepare(
        "UPDATE case_events SET ev_status='done',
            started_at = COALESCE(started_at, NOW()), completed_at = COALESCE(completed_at, NOW())
         WHERE case_id = ? AND step_key = ?"
    );
    $upd->execute([$caseId, $stepKey]);
    if ($upd->rowCount() > 0) return;

    $sp = $db->prepare("SELECT * FROM sla_steps WHERE step_key = ? AND active = 1");
    $sp->execute([$stepKey]);
    $step = $sp->fetch();
    if (!$step) return;
    $ex = $db->prepare("SELECT id FROM case_events WHERE case_id = ? AND step_key = ?");
    $ex->execute([$caseId, $stepKey]);
    if ($ex->fetch()) return;
    $db->prepare(
        "INSERT INTO case_events (case_id, title, ev_status, icon, sort_order, step_key, started_at, completed_at)
         VALUES (?, ?, 'done', 'dot', ?, ?, NOW(), NOW())"
    )->execute([$caseId, $step['label'], (int)$step['sort_order'], $stepKey]);
}

/**
 * caseWorkTrack — สายงานของsubjectตามกลุ่มที่ได้รับมอบหมาย
 *   'general' = กลุ่มที่หัวหน้ากลุ่มมีบทบาทหัวหน้าธุรการ (ฝ่ายบริหารงานทั่วไป — ไม่เกี่ยวข้องกับนิติกร)
 *   'legal'   = กลุ่มงานนิติการปกติ (ค่าเริ่มต้น)
 */
function caseWorkTrack(PDO $db, ?string $groupName): string {
    if (!$groupName) return 'legal';
    try {
        // หัวหน้ากลุ่มมีบทบาทหัวหน้าธุรการจากแหล่งใดแหล่งหนึ่ง:
        //   (1) groups.leader_role  (2) users.role ของหัวหน้ากลุ่ม  (3) group_roles ของกลุ่ม
        $s = $db->prepare(
            "SELECT
                (g.leader_role = 'head_secretary')
                OR (u.role = 'head_secretary')
                OR EXISTS(SELECT 1 FROM group_roles gr WHERE gr.group_id = g.id AND gr.role = 'head_secretary')
             FROM `groups` g LEFT JOIN users u ON u.id = g.leader_id
             WHERE g.name = ? LIMIT 1"
        );
        $s->execute([$groupName]);
        return (int)$s->fetchColumn() === 1 ? 'general' : 'legal';
    } catch (Throwable) {
        // fallback: เผื่อ group_roles ยังไม่มี — เช็คเฉพาะ leader_role / users.role
        try {
            $s = $db->prepare(
                "SELECT (g.leader_role = 'head_secretary') OR (u.role = 'head_secretary')
                 FROM `groups` g LEFT JOIN users u ON u.id = g.leader_id WHERE g.name = ? LIMIT 1"
            );
            $s->execute([$groupName]);
            return (int)$s->fetchColumn() === 1 ? 'general' : 'legal';
        } catch (Throwable) { return 'legal'; }
    }
}

/** trackSlaKey — แปลง step_key มาตรฐาน (สายนิติการ) เป็น key ของสายบริหารทั่วไป (ga_*) */
function trackSlaKey(string $track, string $key): string {
    if ($track !== 'general') return $key;
    // สายบริหารทั่วไป: ไม่ผ่าน ผอ.กลุ่ม — dir_admin มอบหมายเจ้าหน้าที่ธุรการโดยตรง
    // จึงยุบขั้น "เสนอ ผอ.กลุ่ม" เข้ากับขั้น "มอบหมายเจ้าหน้าที่ธุรการ" (ga_assign)
    return [
        'propose_group' => 'ga_assign',
        'assign'        => 'ga_assign',
        'investigate'   => 'ga_execute',
        'propose_boss'  => 'ga_propose_boss',
        'order'         => 'ga_order',
    ][$key] ?? $key;
}

/** กลุ่มร่วมดำเนินการของsubject (cases.co_groups เก็บ JSON array) → array ชื่อกลุ่ม */
function cgtsCoGroups($raw): array {
    if (is_array($raw)) return array_values(array_filter($raw, 'is_string'));
    if (!$raw) return [];
    $a = json_decode((string)$raw, true);
    return is_array($a) ? array_values(array_filter($a, fn($x) => is_string($x) && $x !== '')) : [];
}

/** slaKeyForCase — track-aware step_key จาก assigned_group ของsubject */
function slaKeyForCase(PDO $db, string $caseId, string $key): string {
    try {
        $cols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
        if (!in_array('assigned_group', $cols)) return $key;
        $s = $db->prepare("SELECT assigned_group FROM cases WHERE id = ?");
        $s->execute([$caseId]);
        return trackSlaKey(caseWorkTrack($db, $s->fetchColumn() ?: null), $key);
    } catch (Throwable) { return $key; }
}

/** บทบาทที่ตั้งค่า SLA ของระบบ และปรับ SLA รายsubjectได้ */
/** ผอ.กลุ่ม — 3 บทบาทระดับเดียวกัน ต่างกันที่กลุ่มงาน (กลุ่มที่ดูแลกำหนดจาก groups.leader_id) */
const DIR_LEGAL_ROLES = ['dir_legal', 'dir_legal2', 'dir_legal3'];
function is_dir_legal(?string $role): bool { return in_array($role, DIR_LEGAL_ROLES, true); }

/** เหตุการณ์ "ส่งรายงานกลับให้นิติกรแก้ไข" ทุกระดับ (ผอ.กลุ่ม / ผอ.สำนัก / ถูกตีกลับหลังส่งหน่วยงานภายนอก) */
const REVISE_TITLES = ['ผอ.กลุ่มส่งกลับให้แก้ไขรายงาน', 'ผอ.สำนักส่งกลับให้นิติกรแก้ไข', 'ถูกตีกลับให้แก้ไข — ส่งนิติกรแก้ไข'];

/** แจ้งเตือนในระบบถึงผู้ใช้ (ข้ามถ้าไม่มีผู้รับ) */
function notify_user(PDO $db, $userId, ?string $caseId, string $type, string $title, string $body = ''): void {
    if (!$userId) return;
    try {
        $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
           ->execute([(int)$userId, $caseId, $type, $title, $body]);
    } catch (Throwable) {}
}
/** แจ้งเตือนถึงบัญชีผู้ใช้ที่ผูกกับเจ้าหน้าที่ (officers.id) */
function notify_officer(PDO $db, $officerId, ?string $caseId, string $type, string $title, string $body = ''): void {
    if (!$officerId) return;
    try {
        $u = $db->prepare("SELECT id FROM users WHERE officer_id = ? AND active = 1 LIMIT 1");
        $u->execute([$officerId]);
        notify_user($db, $u->fetchColumn() ?: null, $caseId, $type, $title, $body);
    } catch (Throwable) {}
}
/** แจ้งเตือนทุกคนในบทบาทที่กำหนด */
function notify_role(PDO $db, string $role, ?string $caseId, string $type, string $title, string $body = ''): void {
    try {
        $q = $db->prepare("SELECT id FROM users WHERE role = ? AND active = 1");
        $q->execute([$role]);
        foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $uid) notify_user($db, $uid, $caseId, $type, $title, $body);
    } catch (Throwable) {}
}
/** ชื่อsubjectแบบสั้นสำหรับหัวข้อแจ้งเตือน */
function case_subject_short(PDO $db, string $caseId, int $len = 60): string {
    try {
        $s = $db->prepare("SELECT subject FROM cases WHERE id = ?");
        $s->execute([$caseId]);
        return mb_substr($s->fetchColumn() ?: $caseId, 0, $len);
    } catch (Throwable) { return $caseId; }
}

/** ชื่อกลุ่มที่ผู้ใช้เป็นหัวหน้า (groups.leader_id) */
function leader_group_names(PDO $db, int $userId): array {
    try {
        $s = $db->prepare("SELECT name FROM `groups` WHERE leader_id = ?");
        $s->execute([$userId]);
        return $s->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable) { return []; }
}

/**
 * ผู้ใช้ดำเนินการในฐานะ ผอ.กลุ่ม ของsubjectนี้ได้หรือไม่ (มอบหมาย/ส่งกลับ/เสนอรายงาน)
 * admin ได้ทุกsubject · หัวหน้ากลุ่มของ assigned_group ได้ · ผอ.กลุ่มที่ยังไม่ได้ผูกกลุ่มใดเลย ได้ (แบบเดิม)
 * ผอ.กลุ่มที่ผูกกลุ่มแล้ว จัดการได้เฉพาะsubjectของกลุ่มตน — กลุ่มร่วมดำเนินการใช้ "subjectย่อย" ของกลุ่มตนเอง
 */
function can_lead_case(PDO $db, array $auth, array $case): bool {
    if (($auth['role'] ?? '') === 'admin') return true;
    $mine = leader_group_names($db, (int)$auth['id']);
    $g = trim((string)($case['assigned_group'] ?? ''));
    if ($g !== '' && in_array($g, $mine, true)) return true;
    return is_dir_legal($auth['role'] ?? null) && !$mine;
}

const SLA_EDIT_ROLES = ['admin', 'dir_legal', 'dir_legal2', 'dir_legal3', 'head_secretary'];

/** SLA เฉพาะsubject {step_key: วัน} — ว่าง = ใช้ค่าเริ่มต้นของระบบ */
function case_sla_overrides(PDO $db, string $caseId): array {
    try {
        $s = $db->prepare('SELECT sla_override FROM cases WHERE id = ?');
        $s->execute([$caseId]);
        $j = json_decode((string)$s->fetchColumn(), true);
        if (!is_array($j)) return [];
        $out = [];
        foreach ($j as $k => $v) if ((int)$v >= 1) $out[(string)$k] = (int)$v;
        return $out;
    } catch (Throwable) { return []; }
}

/** หัวหน้าธุรการปรับ SLA เฉพาะsubjectได้ไม่เกินค่าของระบบ (ผอ.กลุ่ม / admin ขยายได้) */
function sla_capped_to_system(?string $role): bool {
    return $role === 'head_secretary';
}

/**
 * บันทึก SLA เฉพาะsubject {step_key: วัน|null} — ค่าว่าง/เท่าค่าระบบ = ใช้ค่าเริ่มต้น
 * ตรวจช่วงวัน (และเพดานค่าระบบตามบทบาท) แล้วบันทึก audit; err() ถ้าข้อมูลไม่ถูกต้อง
 */
function save_case_sla_override(PDO $db, string $caseId, array $in, ?string $role): void {
    [$new, $defaults] = check_sla_override($db, $in, $role);
    $old = case_sla_overrides($db, $caseId);
    $db->prepare('UPDATE cases SET sla_override = ? WHERE id = ?')->execute([$new ? json_encode($new) : null, $caseId]);
    $chg = [];
    foreach (array_unique(array_merge(array_keys($old), array_keys($new))) as $k) {
        $from = $old[$k] ?? (int)($defaults[$k]['days_allowed'] ?? 0);
        $to   = $new[$k] ?? (int)($defaults[$k]['days_allowed'] ?? 0);
        if ($from !== $to) $chg[] = ($defaults[$k]['label'] ?? $k) . " {$from}→{$to} วัน";
    }
    if ($chg) audit('case_sla_override', $caseId, implode(', ', $chg));
}

/** ตรวจ SLA เฉพาะsubject → [ค่าที่ต่างจากระบบ {step_key: วัน}, ค่าระบบตาม step_key]; err() ถ้าไม่ถูกต้อง */
function check_sla_override(PDO $db, array $in, ?string $role): array {
    $defaults = [];
    foreach ($db->query('SELECT step_key, label, days_allowed FROM sla_steps')->fetchAll() as $r) $defaults[$r['step_key']] = $r;
    $cap = sla_capped_to_system($role);
    $new = [];
    foreach ($in as $k => $v) {
        if (!isset($defaults[$k]) || $v === null || $v === '') continue;
        $d   = (int)$v;
        $def = (int)$defaults[$k]['days_allowed'];
        if ($d < 1 || $d > 3650) err('จำนวนวันต้องอยู่ระหว่าง 1 ถึง 3650');
        if ($cap && $d > $def) err('"' . $defaults[$k]['label'] . '" ต้องไม่เกิน ' . $def . ' วัน ตาม SLA ของระบบ');
        if ($d !== $def) $new[$k] = $d;
    }
    return [$new, $defaults];
}

const ROLE_PRIORITY = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];

/**
 * getRoleCandidates — รวมบทบาทจากทุกแหล่ง คืนเป็น array (ไม่ซ้ำ) เรียงจากสิทธิ์สูง→ต่ำ
 *   (1) บทบาทส่วนตัว  (2) บทบาทของทุกกลุ่มที่สังกัด  (3) บทบาทหัวหน้ากลุ่มที่ได้รับแต่งตั้ง
 */
function getRoleCandidates(PDO $db, int $userId, ?string $personalRole, ?string $groupName, bool $withDelegation = true): array {
    $candidates = [];
    if ($personalRole) $candidates[] = $personalRole;

    if ($groupName) {
        try {
            $gr = $db->prepare("SELECT gr.role FROM group_roles gr JOIN `groups` g ON g.id = gr.group_id WHERE g.name = ?");
            $gr->execute([$groupName]);
            foreach ($gr->fetchAll(PDO::FETCH_COLUMN) as $r) { if ($r) $candidates[] = $r; }
        } catch (Throwable) {}
    }
    try {
        $lg = $db->prepare('SELECT leader_role FROM `groups` WHERE leader_id = ? AND leader_role IS NOT NULL');
        $lg->execute([$userId]);
        foreach ($lg->fetchAll(PDO::FETCH_COLUMN) as $r) { if ($r) $candidates[] = $r; }
    } catch (Throwable) {}

    // (3b) บทบาทเพิ่มเติมที่กำหนดให้ผู้ใช้โดยตรง
    foreach (user_extra_roles($db, $userId) as $r) $candidates[] = $r;

    // unique + เรียงตามสิทธิ์ (สูง→ต่ำ)
    $uniq = array_values(array_unique(array_filter($candidates, fn($c) => in_array($c, ROLE_PRIORITY, true))));
    usort($uniq, fn($a, $b) => array_search($b, ROLE_PRIORITY, true) - array_search($a, ROLE_PRIORITY, true));
    $uniq = $uniq ?: ['officer'];
    // (4) ได้รับมอบหมายให้ทำหน้าที่แทนหัวหน้าธุรการ — to ท้าย ไม่เป็นบทบาทเริ่มต้น
    return $withDelegation ? hs_apply_delegation($db, $userId, $uniq) : $uniq;
}

/** resolveEffectiveRole — บทบาทสูงสุด (ตัวแรกของ candidates) */
function resolveEffectiveRole(PDO $db, int $userId, ?string $personalRole, ?string $groupName): string {
    return getRoleCandidates($db, $userId, $personalRole, $groupName)[0] ?? 'officer';
}

/** getLeaderGroups — กลุ่มที่ผู้ใช้เป็นหัวหน้า พร้อม leader_role (สำหรับแสดงชื่อกลุ่มto ท้ายบทบาท) */
function getLeaderGroups(PDO $db, int $userId): array {
    try {
        $s = $db->prepare('SELECT name, leader_role FROM `groups` WHERE leader_id = ?');
        $s->execute([$userId]);
        return $s->fetchAll() ?: [];
    } catch (Throwable) { return []; }
}

function audit(string $action, ?string $target = null, ?string $detail = null): void {
    try {
        $db = getDB();
        $db->prepare('INSERT INTO audit_log (user_id, action, target_id, detail, ip) VALUES (?,?,?,?,?)')
           ->execute([$_SESSION['user_id'] ?? null, $action, $target, $detail, $_SERVER['REMOTE_ADDR'] ?? null]);
    } catch (Throwable) {}
}

/* ── ข้อมูลทดสอบ ─────────────────────────────────────────────
   สำนวนทดสอบมีเลขลงท้าย -TEST (เช่น CMP-2569-0001-TEST) เพื่อไม่ให้นับเลขปนกับเลขจริง:
   nextCaseId() นับเฉพาะเลขที่ยาว <prefix>+4 หลักพอดี จึงข้ามเลขทดสอบโดยอัตโนมัติ
   เลขรับภายในกลุ่มของsubjectทดสอบแยกลำดับด้วย group_receipts.is_test และลงท้าย -TEST เช่นกัน */
const CGTS_TEST_SUFFIX = '-TEST';

function is_test_case_id(?string $id): bool {
    return $id !== null && str_contains($id, CGTS_TEST_SUFFIX);
}

/** "<PFX>-<ปี พ.ศ.>-" ตามค่าตั้ง case_id_prefix */
function case_id_prefix(PDO $db): string {
    try { $pfx = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_prefix'")->fetchColumn(); }
    catch (Throwable) { $pfx = null; }
    $pfx = preg_replace('/[^A-Za-z0-9ก-๙]/', '', $pfx ?: 'CMP');
    return $pfx . '-' . (date('Y') + 543) . '-';
}

/** เลขสำนวนทดสอบถัดไป: <PFX>-<ปี>-<ลำดับ 4 หลัก>-TEST (ลำดับแยกจากเลขจริง) */
function next_test_case_id(PDO $db): string {
    $prefix = case_id_prefix($db);
    $s = $db->prepare("SELECT id FROM cases WHERE id LIKE ? AND LENGTH(id) = ? ORDER BY id DESC LIMIT 1");
    $s->execute([$prefix . '%' . CGTS_TEST_SUFFIX, strlen($prefix) + 4 + strlen(CGTS_TEST_SUFFIX)]);
    $last = $s->fetchColumn();
    $seq  = $last ? ((int)substr($last, strlen($prefix), 4) + 1) : 1;
    return $prefix . str_pad((string)$seq, 4, '0', STR_PAD_LEFT) . CGTS_TEST_SUFFIX;
}

/** ลบสำนวนหนึ่งsubject + ไฟล์ + ทุกตารางที่อ้างถึง (ใช้กับข้อมูลทดสอบ) — โยน exception ถ้าล้มเหลว */
function delete_case_cascade(PDO $db, string $cid): void {
    $uploadDir = __DIR__ . '/../uploads/';
    if ($db->inTransaction()) $db->rollBack();
    $db->beginTransaction();
    try {
        $fs = $db->prepare("SELECT stored_name FROM case_files WHERE case_id = ?");
        $fs->execute([$cid]);
        $files = $fs->fetchAll(PDO::FETCH_COLUMN);
        try {
            $ea = $db->prepare("SELECT attachment_path FROM case_events WHERE case_id = ? AND attachment_path IS NOT NULL");
            $ea->execute([$cid]);
            $files = array_merge($files, $ea->fetchAll(PDO::FETCH_COLUMN));
        } catch (Throwable) {}
        try { $db->prepare("UPDATE cases SET origin_case_id = NULL WHERE origin_case_id = ?")->execute([$cid]); } catch (Throwable) {}
        try { $db->prepare("UPDATE cases SET parent_case_id = NULL WHERE parent_case_id = ?")->execute([$cid]); } catch (Throwable) {}
        foreach (['case_files','case_events','case_task_proposals','notifications','notification_log',
                  'group_receipts','case_tasks','calendar_events'] as $tbl) {
            try { $db->prepare("DELETE FROM `$tbl` WHERE case_id = ?")->execute([$cid]); } catch (Throwable) {}
        }
        try { $db->prepare("UPDATE circulars SET case_id = NULL WHERE case_id = ?")->execute([$cid]); } catch (Throwable) {}
        $db->prepare("DELETE FROM cases WHERE id = ?")->execute([$cid]);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    // ลบไฟล์จริงหลัง commit — ข้ามไฟล์ที่subjectอื่นยังใช้อยู่
    $used = $db->prepare("SELECT 1 FROM case_files WHERE stored_name = ? LIMIT 1");
    foreach (array_unique(array_filter($files)) as $sn) {
        $used->execute([$sn]);
        if (!$used->fetchColumn() && is_file($uploadDir . $sn)) @unlink($uploadDir . $sn);
    }
}
