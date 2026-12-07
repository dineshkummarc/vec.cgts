<?php
/* ============================================================
   api/dsig.php — จัดการใบรับรองลายเซ็นดิจิทัล PAdES (ฟีเจอร์ทดลอง — ระยะ 3)

   GET  → { ready, personal, org:{available, info}, admin? }
   POST action=personal_upload   multipart: file (.p12/.pfx), cert_password, password (passwordเข้าระบบ)
        action=personal_test     JSON: { cert_password, password }   สร้างใบรับรองทดสอบ self-signed ของตนเอง
        action=personal_delete   JSON: { password }
   admin:
        action=org_upload        multipart: file, cert_password
        action=org_test          JSON: { name }   สร้างตราประทับทดสอบ self-signed ของหน่วยงาน
        action=org_delete
        action=settings          JSON: { tsa_url, org_scope }
        action=tsa_test          JSON: { tsa_url }   ทดลองขอเวลาประทับ
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_dsig.php';

$auth = require_auth();
$db   = getDB();
$uid  = (int)$auth['id'];
$isAdmin = $auth['role'] === 'admin';

function dsig_state(PDO $db, array $auth, bool $isAdmin): array {
    $row = dsig_personal($db, (int)$auth['id']);
    $org = dsig_get($db, 'dsig_org_p12') !== '';
    $orgInfo = $org ? dsig_public_info(json_decode(dsig_get($db, 'dsig_org_info'), true) ?: []) : null;
    $out = [
        'ready'    => dsig_ready($db),
        'personal' => $row ? dsig_public_info(json_decode((string)$row['info_json'], true) ?: []) : null,
        'org'      => ['available' => dsig_org_allowed($db, $auth), 'info' => dsig_org_allowed($db, $auth) ? $orgInfo : null],
        'tsa'      => trim(dsig_get($db, 'dsig_tsa_url')) !== '',
    ];
    if ($isAdmin) $out['admin'] = [
        'org' => $orgInfo, 'tsa_url' => dsig_get($db, 'dsig_tsa_url'),
        'org_scope' => dsig_get($db, 'dsig_org_scope') === 'all' ? 'all' : 'exec',
    ];
    return $out;
}

function dsig_check_login_password(PDO $db, int $uid, string $pass, string $what): void {
    $q = $db->prepare("SELECT password_hash FROM users WHERE id = ? AND active = 1");
    $q->execute([$uid]);
    if ($pass === '' || !password_verify($pass, (string)$q->fetchColumn())) {
        audit('dsig_denied', null, "{$what}: passwordเข้าระบบไม่ถูกต้อง");
        err('passwordเข้าระบบไม่ถูกต้อง', 403);
    }
}

function dsig_store_personal(PDO $db, int $uid, string $p12, array $info): void {
    $db->prepare("INSERT INTO user_certificates (user_id, p12_enc, subject, issuer, serial, valid_from, valid_to, self_signed, info_json)
                  VALUES (?,?,?,?,?,?,?,?,?)
                  ON DUPLICATE KEY UPDATE p12_enc=VALUES(p12_enc), subject=VALUES(subject), issuer=VALUES(issuer), serial=VALUES(serial),
                    valid_from=VALUES(valid_from), valid_to=VALUES(valid_to), self_signed=VALUES(self_signed), info_json=VALUES(info_json), created_at=NOW()")
       ->execute([$uid, ai_encrypt(base64_encode($p12)), mb_substr($info['subject'], 0, 500), mb_substr($info['issuer'], 0, 500), $info['serial'],
                  $info['valid_from'], $info['valid_to'], $info['self_signed'] ? 1 : 0, json_encode($info, JSON_UNESCAPED_UNICODE)]);
}

function dsig_read_p12_upload(): string {
    $f = upload_take('file');
    if ((int)$f['size'] > 200 * 1024) err('ไฟล์ใบรับรองใหญ่เกิน 200 KB', 413);
    if (!preg_match('/\.(p12|pfx)$/i', (string)$f['name'])) err('รองรับเฉพาะไฟล์ .p12 หรือ .pfx', 422);
    $b = (string)file_get_contents($f['tmp_name']);
    @unlink($f['tmp_name']);
    return $b;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') json_out(dsig_state($db, $auth, $isAdmin));
if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('Method not allowed', 405);
if (!dsig_ready($db)) err('ระบบยังไม่รองรับลายเซ็นดิจิทัล (รอปรับโครงสร้างฐานข้อมูล — โหลดหน้าระบบใหม่)', 409);

$isMultipart = str_starts_with((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/');
$in = $isMultipart ? $_POST : (json_decode(file_get_contents('php://input'), true) ?: []);
$action = (string)($in['action'] ?? '');

try {
    switch ($action) {
        case 'personal_upload': {
            dsig_check_login_password($db, $uid, (string)($in['password'] ?? ''), 'personal_upload');
            $p12 = dsig_read_p12_upload();
            $info = dsig_inspect_p12($p12, (string)($in['cert_password'] ?? ''));
            dsig_store_personal($db, $uid, $p12, $info);
            audit('dsig_cert_add', null, "personal subject={$info['subject']} serial={$info['serial']}");
            break;
        }
        case 'personal_test': {
            dsig_check_login_password($db, $uid, (string)($in['password'] ?? ''), 'personal_test');
            $cp = (string)($in['cert_password'] ?? '');
            if (mb_strlen($cp) < 6) err('passwordของใบรับรองต้องยาวอย่างน้อย 6 ตัวอักษร', 422);
            $u = $db->prepare("SELECT display_name, group_name FROM users WHERE id = ?");
            $u->execute([$uid]);
            $me = $u->fetch() ?: [];
            $p12 = pades_make_test_p12((string)($me['display_name'] ?? 'ผู้ใช้'), (string)($me['group_name'] ?? ''), $cp);
            $info = dsig_inspect_p12($p12, $cp);
            dsig_store_personal($db, $uid, $p12, $info);
            audit('dsig_cert_add', null, "personal self-signed test serial={$info['serial']}");
            break;
        }
        case 'personal_delete': {
            dsig_check_login_password($db, $uid, (string)($in['password'] ?? ''), 'personal_delete');
            $db->prepare("DELETE FROM user_certificates WHERE user_id = ?")->execute([$uid]);
            audit('dsig_cert_delete', null, 'personal');
            break;
        }
        case 'org_upload':
        case 'org_test':
        case 'org_delete':
        case 'settings':
        case 'tsa_test': {
            if (!$isAdmin) err('เฉพาะผู้ดูแลระบบ', 403);
            if ($action === 'org_upload') {
                $p12 = dsig_read_p12_upload();
                $cp = (string)($in['cert_password'] ?? '');
                $info = dsig_inspect_p12($p12, $cp);
                dsig_set($db, 'dsig_org_p12', ai_encrypt(base64_encode($p12)));
                dsig_set($db, 'dsig_org_pass', ai_encrypt($cp));
                dsig_set($db, 'dsig_org_info', json_encode($info, JSON_UNESCAPED_UNICODE));
                audit('dsig_org_set', null, "subject={$info['subject']} serial={$info['serial']}");
            } elseif ($action === 'org_test') {
                $name = trim((string)($in['name'] ?? '')) ?: 'ตราประทับดิจิทัลทดสอบ';
                $cp = bin2hex(random_bytes(16));
                $p12 = pades_make_test_p12(mb_substr($name, 0, 60), dsig_get($db, 'office_name'), $cp);
                $info = dsig_inspect_p12($p12, $cp);
                dsig_set($db, 'dsig_org_p12', ai_encrypt(base64_encode($p12)));
                dsig_set($db, 'dsig_org_pass', ai_encrypt($cp));
                dsig_set($db, 'dsig_org_info', json_encode($info, JSON_UNESCAPED_UNICODE));
                audit('dsig_org_set', null, "self-signed test serial={$info['serial']}");
            } elseif ($action === 'org_delete') {
                foreach (['dsig_org_p12', 'dsig_org_pass', 'dsig_org_info'] as $k) dsig_set($db, $k, null);
                audit('dsig_org_delete', null, null);
            } elseif ($action === 'settings') {
                $url = trim((string)($in['tsa_url'] ?? ''));
                if ($url !== '' && !preg_match('#^https?://[^\s]+$#i', $url)) err('URL ของ TSA ไม่ถูกต้อง', 422);
                dsig_set($db, 'dsig_tsa_url', $url);
                dsig_set($db, 'dsig_org_scope', ($in['org_scope'] ?? '') === 'all' ? 'all' : 'exec');
                audit('dsig_settings', null, "tsa={$url} scope=" . (($in['org_scope'] ?? '') === 'all' ? 'all' : 'exec'));
            } else {
                $url = trim((string)($in['tsa_url'] ?? ''));
                if (!preg_match('#^https?://[^\s]+$#i', $url)) err('URL ของ TSA ไม่ถูกต้อง', 422);
                $info = [];
                pades_tsa_token($url, hash('sha256', random_bytes(32), true), $info);
                json_out(['ok' => true, 'tsa_time' => $info['tsa_time'] ?? null]);
            }
            break;
        }
        default:
            err('action ไม่ถูกต้อง', 422);
    }
} catch (RuntimeException $e) {
    err($e->getMessage(), 422);
}

json_out(dsig_state($db, $auth, $isAdmin));
