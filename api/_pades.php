<?php
/* ============================================================
   api/_pades.php — ลายเซ็นดิจิทัล PDF แบบ PAdES (ฟีเจอร์ทดลอง — ระยะ 3)
   SubFilter ETSI.CAdES.detached · baseline B-B (+ B-T เมื่อตั้งค่า TSA RFC 3161)

   ขั้นตอน: เบราว์เซอร์ประทับกล่องลงนามแล้วเพิ่ม signature dictionary ที่มีช่องว่างสำรอง
     /ByteRange [0 /********** /********** /**********]  และ  /Contents <000…000> (PADES_PLACEHOLDER_HEX ตัว)
   เซิร์ฟเวอร์ (pades_sign_pdf) เติม ByteRange จริง → SHA-256 ของไบต์ทั้งไฟล์ยกเว้น /Contents
   → สร้าง CMS SignedData (signed attrs: contentType, messageDigest, signingCertificateV2 — ไม่มี signingTime ตาม PAdES;
     เวลาลงนามอยู่ใน /M และ timestamp token) → เขียน hex ลงช่อง /Contents

   ไม่พึ่ง DB / session — ใช้ได้ทั้งจาก API และสคริปต์ทดสอบ
   ============================================================ */

const PADES_PLACEHOLDER_HEX = 32768;   // ตัวอักษร hex ในช่อง /Contents (= 16 KB สำหรับ CMS + ใบรับรอง + timestamp)
const OID_SHA256       = '2.16.840.1.101.3.4.2.1';
const OID_DATA         = '1.2.840.113549.1.7.1';
const OID_SIGNED_DATA  = '1.2.840.113549.1.7.2';

/* ───────────── DER encoder / reader ───────────── */
function der_len(int $n): string {
    if ($n < 0x80) return chr($n);
    $s = '';
    while ($n > 0) { $s = chr($n & 0xff) . $s; $n >>= 8; }
    return chr(0x80 | strlen($s)) . $s;
}
function der(int $tag, string $content): string { return chr($tag) . der_len(strlen($content)) . $content; }
function der_seq(string ...$parts): string { return der(0x30, implode('', $parts)); }
/** SET OF ใน DER ต้องเรียงตามไบต์ของ encoding */
function der_set(array $items): string { sort($items, SORT_STRING); return der(0x31, implode('', $items)); }
function der_int(int $n): string {
    $s = '';
    do { $s = chr($n & 0xff) . $s; $n >>= 8; } while ($n > 0);
    if (ord($s[0]) & 0x80) $s = "\0" . $s;
    return der(0x02, $s);
}
function der_oid(string $oid): string {
    $p = array_map('intval', explode('.', $oid));
    $out = chr(40 * $p[0] + $p[1]);
    for ($i = 2, $n = count($p); $i < $n; $i++) {
        $v = $p[$i];
        $enc = chr($v & 0x7f);
        $v >>= 7;
        while ($v > 0) { $enc = chr(0x80 | ($v & 0x7f)) . $enc; $v >>= 7; }
        $out .= $enc;
    }
    return der(0x06, $out);
}
function der_octet(string $s): string { return der(0x04, $s); }

/** อ่าน TLV ที่ตำแหน่ง $off → ['tag','off','cs'(เริ่มเนื้อหา),'len','end'] */
function der_read(string $d, int $off): array {
    if ($off + 2 > strlen($d)) throw new RuntimeException('DER สั้นเกินไป');
    $tag = ord($d[$off]);
    $l = ord($d[$off + 1]);
    $p = $off + 2;
    if ($l & 0x80) {
        $n = $l & 0x7f;
        if ($n < 1 || $n > 4) throw new RuntimeException('DER ความยาวไม่ถูกต้อง');
        $l = 0;
        for ($i = 0; $i < $n; $i++) $l = ($l << 8) | ord($d[$p + $i]);
        $p += $n;
    }
    if ($p + $l > strlen($d)) throw new RuntimeException('DER ความยาวเกินข้อมูล');
    return ['tag' => $tag, 'off' => $off, 'cs' => $p, 'len' => $l, 'end' => $p + $l];
}
function der_children(string $d, array $node): array {
    $out = [];
    for ($o = $node['cs']; $o < $node['end']; ) { $c = der_read($d, $o); $out[] = $c; $o = $c['end']; }
    return $out;
}
function der_slice(string $d, array $node): string { return substr($d, $node['off'], $node['end'] - $node['off']); }

/* ───────────── ใบรับรอง ───────────── */
function pades_pem_to_der(string $pem): string {
    if (!preg_match('/-----BEGIN CERTIFICATE-----(.+?)-----END CERTIFICATE-----/s', $pem, $m)) throw new RuntimeException('รูปแบบใบรับรองไม่ถูกต้อง');
    return base64_decode(preg_replace('/\s+/', '', $m[1]));
}

/** issuer (Name) และ serialNumber (INTEGER) แบบ DER ทั้ง TLV จาก tbsCertificate */
function pades_issuer_serial(string $certDer): array {
    $cert = der_read($certDer, 0);
    $tbs  = der_children($certDer, $cert)[0];
    $k    = der_children($certDer, $tbs);
    $i    = ($k[0]['tag'] === 0xA0) ? 1 : 0;          // [0] version (มีใน v3)
    return ['serial' => der_slice($certDer, $k[$i]), 'issuer' => der_slice($certDer, $k[$i + 2])];
}

/** config ขั้นต่ำของ OpenSSL (XAMPP บน Windows มักหา openssl.cnf ไม่เจอ) */
function pades_openssl_cfg(): array {
    $f = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'cgts_openssl_v1.cnf';
    if (!is_file($f)) {
        @file_put_contents($f, "[ req ]\ndistinguished_name = req_dn\nstring_mask = utf8only\nprompt = no\n[ req_dn ]\n"
            . "[ v3_sign ]\nbasicConstraints = critical, CA:FALSE\nkeyUsage = critical, digitalSignature, nonRepudiation\n"
            . "extendedKeyUsage = emailProtection, 1.2.840.113583.1.1.5\nsubjectKeyIdentifier = hash\n");
    }
    return ['config' => $f];
}
function pades_clear_errors(): array { $e = []; while ($m = openssl_error_string()) $e[] = $m; return $e; }

/** อ่านไฟล์ .p12/.pfx → ['cert'=>PEM, 'pkey'=>OpenSSLAsymmetricKey, 'extra'=>[PEM…]] */
function pades_load_p12(string $p12, string $pass): array {
    pades_clear_errors();
    if (!openssl_pkcs12_read($p12, $c, $pass)) {
        $errs = implode(' ', pades_clear_errors());
        if (preg_match('/unsupported|RC2|legacy|algorithm/i', $errs) && !preg_match('/mac verify|bad decrypt/i', $errs))
            throw new RuntimeException('ไฟล์ใบรับรองใช้การเข้ารหัสแบบเก่า (RC2/3DES) — กรุณา export ใหม่โดยเลือก AES-256');
        throw new RuntimeException('passwordใบรับรองไม่ถูกต้อง หรือไฟล์ไม่ใช่ .p12/.pfx');
    }
    $pkey = openssl_pkey_get_private($c['pkey']);
    if (!$pkey || !openssl_x509_check_private_key($c['cert'], $pkey)) throw new RuntimeException('กุญแจส่วนตัวไม่ตรงกับใบรับรอง');
    return ['cert' => $c['cert'], 'pkey' => $pkey, 'extra' => array_values($c['extracerts'] ?? [])];
}

/** ข้อมูลใบรับรองสำหรับแสดงผล */
function pades_cert_info(string $pem): array {
    $x = openssl_x509_parse($pem);
    if (!$x) throw new RuntimeException('อ่านใบรับรองไม่ได้');
    $name = fn($dn) => is_array($dn) ? implode(', ', array_map(fn($k, $v) => $k . '=' . (is_array($v) ? implode('+', $v) : $v), array_keys($dn), $dn)) : (string)$dn;
    $cn = fn($dn) => is_array($dn['CN'] ?? null) ? implode(' ', $dn['CN']) : (string)($dn['CN'] ?? ($dn['O'] ?? ''));
    return [
        'subject_cn' => $cn($x['subject'] ?? []), 'subject' => $name($x['subject'] ?? []),
        'issuer_cn'  => $cn($x['issuer'] ?? []),  'issuer'  => $name($x['issuer'] ?? []),
        'serial'     => (string)($x['serialNumberHex'] ?? ''),
        'valid_from' => date('Y-m-d H:i:s', (int)$x['validFrom_time_t']),
        'valid_to'   => date('Y-m-d H:i:s', (int)$x['validTo_time_t']),
        'self_signed'=> ($x['subject'] ?? null) == ($x['issuer'] ?? null),
        'sha256'     => hash('sha256', pades_pem_to_der($pem)),
    ];
}

/** สร้างใบรับรองทดสอบแบบ self-signed (RSA 2048, SHA-256) → ไบต์ .p12 */
function pades_make_test_p12(string $cn, string $org, string $pass, int $days = 730): string {
    $cfg = pades_openssl_cfg();
    $key = openssl_pkey_new($cfg + ['private_key_type' => OPENSSL_KEYTYPE_RSA, 'private_key_bits' => 2048]);
    if (!$key) throw new RuntimeException('สร้างกุญแจไม่สำเร็จ');
    $dn = ['commonName' => mb_substr($cn, 0, 60), 'countryName' => 'TH'];
    if ($org !== '') $dn['organizationName'] = mb_substr($org, 0, 60);
    $csr = openssl_csr_new($dn, $key, $cfg + ['digest_alg' => 'sha256']);
    $x = $csr ? openssl_csr_sign($csr, null, $key, $days, $cfg + ['digest_alg' => 'sha256', 'x509_extensions' => 'v3_sign'], random_int(1, PHP_INT_MAX)) : false;
    if (!$x || !openssl_pkcs12_export($x, $out, $key, $pass, ['friendly_name' => $cn])) throw new RuntimeException('สร้างใบรับรองไม่สำเร็จ');
    pades_clear_errors();
    return $out;
}

/* ───────────── RFC 3161 timestamp (PAdES B-T) ───────────── */
function pades_tsa_token(string $url, string $hash, ?array &$info = null): string {
    $nonce = random_bytes(8);
    $nonce[0] = chr((ord($nonce[0]) & 0x7f) | 0x01);
    $req = der_seq(der_int(1), der_seq(der_seq(der_oid(OID_SHA256)), der_octet($hash)), der(0x02, $nonce), "\x01\x01\xff");
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $req, CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/timestamp-query'], CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 20,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS]);
    $resp = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $cerr = curl_error($ch);
    curl_close($ch);
    if ($resp === false || $code !== 200) throw new RuntimeException('ขอเวลาประทับจาก TSA ไม่สำเร็จ' . ($cerr ? " ({$cerr})" : " (HTTP {$code})"));
    $root = der_read($resp, 0);
    $k = der_children($resp, $root);
    $status = der_children($resp, $k[0])[0] ?? null;
    $st = $status ? ord(substr($resp, $status['cs'], 1)) : 9;
    if (!in_array($st, [0, 1], true) || !isset($k[1])) throw new RuntimeException('TSA ปฏิเสธคำขอเวลาประทับ (status ' . $st . ')');
    $token = der_slice($resp, $k[1]);
    if (strpos($token, $hash) === false) throw new RuntimeException('เวลาประทับจาก TSA ไม่ตรงกับลายเซ็น');
    if (preg_match('/\x18[\x0f-\x18](\d{14})(?:\.\d+)?Z/', $token, $m)) {
        $t = DateTime::createFromFormat('YmdHis', $m[1], new DateTimeZone('UTC'));
        if ($t) { $t->setTimezone(new DateTimeZone(date_default_timezone_get())); $info['tsa_time'] = $t->format('Y-m-d H:i:s'); }
    }
    $info['tsa_url'] = $url;
    return $token;
}

/* ───────────── CMS SignedData (CAdES) ───────────── */
function pades_cms(string $contentDigest, string $certPem, array $extraPems, $pkey, ?string $tsaUrl = null, ?array &$info = null): string {
    $certDer = pades_pem_to_der($certPem);
    ['serial' => $serial, 'issuer' => $issuer] = pades_issuer_serial($certDer);
    $sha256 = der_seq(der_oid(OID_SHA256));

    // ESS signing-certificate-v2 (hashAlgorithm = SHA-256 ค่าเริ่มต้น จึงละไว้)
    $essCertIdV2 = der_seq(der_octet(hash('sha256', $certDer, true)), der_seq(der_seq(der(0xA4, $issuer)), $serial));
    $attrs = [
        der_seq(der_oid('1.2.840.113549.1.9.3'), der_set([der_oid(OID_DATA)])),                      // contentType
        der_seq(der_oid('1.2.840.113549.1.9.4'), der_set([der_octet($contentDigest)])),              // messageDigest
        der_seq(der_oid('1.2.840.113549.1.9.16.2.47'), der_set([der_seq(der_seq($essCertIdV2))])),   // signingCertificateV2
    ];
    sort($attrs, SORT_STRING);
    $attrsContent = implode('', $attrs);

    $det = openssl_pkey_get_details($pkey);
    $sigAlg = ($det['type'] ?? null) === OPENSSL_KEYTYPE_EC
        ? der_seq(der_oid('1.2.840.10045.4.3.2'))                       // ecdsa-with-SHA256
        : der_seq(der_oid('1.2.840.113549.1.1.11'), "\x05\x00");        // sha256WithRSAEncryption
    if (!openssl_sign(der(0x31, $attrsContent), $sig, $pkey, OPENSSL_ALGO_SHA256)) throw new RuntimeException('ลงนามด้วยกุญแจส่วนตัวไม่สำเร็จ');

    $si = [der_int(1), der_seq($issuer, $serial), $sha256, der(0xA0, $attrsContent), $sigAlg, der_octet($sig)];
    if ($tsaUrl) {
        $tok = pades_tsa_token($tsaUrl, hash('sha256', $sig, true), $info);
        $si[] = der(0xA1, der_seq(der_oid('1.2.840.113549.1.9.16.2.14'), der_set([$tok])));   // signatureTimeStampToken
    }
    $certs = $certDer;
    foreach ($extraPems as $p) { try { $certs .= pades_pem_to_der($p); } catch (Throwable) {} }
    $signedData = der_seq(der_int(1), der_set([$sha256]), der_seq(der_oid(OID_DATA)), der(0xA0, $certs), der_set([der_seq(...$si)]));
    return der_seq(der_oid(OID_SIGNED_DATA), der(0xA0, $signedData));
}

/* ───────────── เติมลายเซ็นในช่องว่างที่เตรียมไว้ใน PDF ───────────── */
function pades_sign_pdf(string $pdf, string $certPem, array $extraPems, $pkey, ?string $tsaUrl = null, ?array &$info = null): string {
    if (!preg_match('/\/ByteRange\s*\[\s*0\s+\/\*{10}\s+\/\*{10}\s+\/\*{10}\s*\]/', $pdf, $m, PREG_OFFSET_CAPTURE))
        throw new RuntimeException('ไม่พบช่องลายเซ็นดิจิทัลในไฟล์ PDF');
    $brPos = $m[0][1];
    $brLen = strlen($m[0][0]);
    $ph = '<' . str_repeat('0', PADES_PLACEHOLDER_HEX) . '>';
    $a = strpos($pdf, $ph);
    if ($a === false || strpos($pdf, $ph, $a + 1) !== false) throw new RuntimeException('ช่องลายเซ็นดิจิทัลในไฟล์ PDF ไม่ถูกต้อง');
    $b = $a + strlen($ph);
    $br = '/ByteRange [0 ' . $a . ' ' . $b . ' ' . (strlen($pdf) - $b) . ']';
    if (strlen($br) > $brLen) throw new RuntimeException('ช่อง ByteRange เล็กเกินไป');
    $pdf = substr_replace($pdf, str_pad($br, $brLen, ' '), $brPos, $brLen);

    $digest = hash('sha256', substr($pdf, 0, $a) . substr($pdf, $b), true);
    $cms = pades_cms($digest, $certPem, $extraPems, $pkey, $tsaUrl, $info);
    $hex = bin2hex($cms);
    if (strlen($hex) > PADES_PLACEHOLDER_HEX) throw new RuntimeException('ลายเซ็นดิจิทัลใหญ่เกินช่องที่สำรองไว้');
    $info['cms_bytes'] = strlen($cms);
    return substr_replace($pdf, '<' . str_pad($hex, PADES_PLACEHOLDER_HEX, '0') . '>', $a, strlen($ph));
}
