<?php
/* ============================================================
   api/_dsig.php — ใบรับรองสำหรับลายเซ็นดิจิทัล PAdES (ฟีเจอร์ทดลอง — ระยะ 3) — ต้อง require _common.php ก่อน
   - ใบรับรองส่วนตัว: ตาราง user_certificates (.p12 เข้ารหัส · ไม่เก็บรหัสผ่านของไฟล์)
   - ตราประทับดิจิทัลของหน่วยงาน (e-seal): app_settings dsig_org_p12 / dsig_org_pass (เข้ารหัสทั้งคู่ — ระบบใช้ลงนามได้เอง)
   - dsig_tsa_url: RFC 3161 TSA (ว่าง = PAdES B-B, มีค่า = B-T)
   - dsig_org_scope: exec (เฉพาะผู้บริหาร/admin) | all (ผู้ลงนามทุกบทบาท)
   ============================================================ */
require_once __DIR__ . '/_ai.php';      // ai_encrypt / ai_decrypt
require_once __DIR__ . '/_pades.php';

const DSIG_EXEC_ROLES = ['admin', 'dir_legal', 'dir_legal2', 'dir_legal3', 'dir_admin', 'deputy_secretary', 'secretary'];

function dsig_get(PDO $db, string $key): string {
    try { $q = $db->prepare("SELECT `value` FROM app_settings WHERE `key` = ?"); $q->execute([$key]); return (string)($q->fetchColumn() ?: ''); }
    catch (Throwable) { return ''; }
}
function dsig_set(PDO $db, string $key, ?string $val): void {
    if ($val === null) { $db->prepare("DELETE FROM app_settings WHERE `key` = ?")->execute([$key]); return; }
    $db->prepare("INSERT INTO app_settings (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)")->execute([$key, $val]);
}

function dsig_ready(PDO $db): bool {
    static $ok = null;
    if ($ok === null) { try { $db->query("SELECT 1 FROM user_certificates LIMIT 0"); $ok = true; } catch (Throwable) { $ok = false; } }
    return $ok;
}

/** ตราประทับดิจิทัลของหน่วยงาน (ถ้าตั้งค่าไว้) → ['p12','pass','info'] */
function dsig_org(PDO $db): ?array {
    $p12 = dsig_get($db, 'dsig_org_p12');
    if ($p12 === '') return null;
    return ['p12' => base64_decode(ai_decrypt($p12)), 'pass' => ai_decrypt(dsig_get($db, 'dsig_org_pass')),
            'info' => json_decode(dsig_get($db, 'dsig_org_info'), true) ?: []];
}
function dsig_org_allowed(PDO $db, array $auth): bool {
    if (dsig_get($db, 'dsig_org_p12') === '') return false;
    return dsig_get($db, 'dsig_org_scope') === 'all' || in_array($auth['role'] ?? '', DSIG_EXEC_ROLES, true);
}

function dsig_personal(PDO $db, int $uid): ?array {
    if (!dsig_ready($db)) return null;
    $q = $db->prepare("SELECT * FROM user_certificates WHERE user_id = ?");
    $q->execute([$uid]);
    return $q->fetch() ?: null;
}

/** ข้อมูลใบรับรองสำหรับส่งให้เบราว์เซอร์ (ไม่มีไฟล์/กุญแจ) */
function dsig_public_info(array $info): array {
    $now = time();
    return [
        'subject_cn' => $info['subject_cn'] ?? '', 'subject' => $info['subject'] ?? '',
        'issuer_cn' => $info['issuer_cn'] ?? '', 'issuer' => $info['issuer'] ?? '',
        'serial' => $info['serial'] ?? '', 'valid_from' => $info['valid_from'] ?? null, 'valid_to' => $info['valid_to'] ?? null,
        'self_signed' => !empty($info['self_signed']), 'sha256' => $info['sha256'] ?? '',
        'expired' => !empty($info['valid_to']) && strtotime($info['valid_to']) < $now,
        'not_yet_valid' => !empty($info['valid_from']) && strtotime($info['valid_from']) > $now + 300,
    ];
}

/** ตรวจไฟล์ .p12 ก่อนเก็บ → ข้อมูลใบรับรอง (โยน RuntimeException ถ้าใช้ไม่ได้) */
function dsig_inspect_p12(string $p12, string $pass): array {
    $c = pades_load_p12($p12, $pass);
    $info = pades_cert_info($c['cert']);
    if (strtotime($info['valid_to']) < time()) throw new RuntimeException('ใบรับรองหมดอายุแล้ว (' . $info['valid_to'] . ')');
    return $info;
}

/**
 * ลงนามดิจิทัลในไฟล์ PDF ที่มีช่องลายเซ็นสำรองไว้แล้ว
 * $mode: personal (ต้องมีรหัสผ่าน .p12) | org (ตราประทับของหน่วยงาน)
 * คืน [ไบต์ PDF ที่ลงนามแล้ว, ข้อมูลลายเซ็นสำหรับ stamp_meta]
 */
function dsig_sign_pdf(PDO $db, array $auth, string $mode, string $certPass, string $pdf): array {
    if ($mode === 'org') {
        if (!dsig_org_allowed($db, $auth)) throw new RuntimeException('ท่านไม่มีสิทธิ์ใช้ตราประทับดิจิทัลของหน่วยงาน');
        $org = dsig_org($db);
        $c = pades_load_p12($org['p12'], $org['pass']);
    } elseif ($mode === 'personal') {
        $row = dsig_personal($db, (int)$auth['id']);
        if (!$row) throw new RuntimeException('ยังไม่ได้เพิ่มใบรับรองดิจิทัลส่วนตัว');
        if ($certPass === '') throw new RuntimeException('กรุณากรอกรหัสผ่านของใบรับรอง');
        $c = pades_load_p12(base64_decode(ai_decrypt($row['p12_enc'])), $certPass);
    } else {
        throw new RuntimeException('รูปแบบลายเซ็นดิจิทัลไม่ถูกต้อง');
    }
    $ci = pades_cert_info($c['cert']);
    if (strtotime($ci['valid_to']) < time()) throw new RuntimeException('ใบรับรองหมดอายุแล้ว');
    if (strtotime($ci['valid_from']) > time() + 300) throw new RuntimeException('ใบรับรองยังไม่ถึงวันเริ่มใช้งาน');
    $tsa = trim(dsig_get($db, 'dsig_tsa_url'));
    $info = [];
    $out = pades_sign_pdf($pdf, $c['cert'], $c['extra'], $c['pkey'], $tsa !== '' ? $tsa : null, $info);
    return [$out, [
        'mode' => $mode, 'level' => isset($info['tsa_time']) ? 'PAdES-B-T' : 'PAdES-B-B',
        'subject_cn' => $ci['subject_cn'], 'issuer_cn' => $ci['issuer_cn'], 'serial' => $ci['serial'],
        'self_signed' => $ci['self_signed'], 'cert_sha256' => $ci['sha256'], 'valid_to' => $ci['valid_to'],
        'tsa_time' => $info['tsa_time'] ?? null,
    ]];
}
