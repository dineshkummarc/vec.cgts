<?php
/* ============================================================
   verify.php — Public page for verifying documents signed within the system (Experimental feature — Phase 2)
Accessed via a QR code found in the signature box: verify.php?c=<16-character verification code>
- No login required — displays only the information necessary for verification (signatory, position, timestamp, and SHA-256 hash). 
Sensitive details such as filenames, reference numbers, or specific directives are not displayed (in compliance with PDPA).
- Allows users to upload a received file to compare its SHA-256 hash against the version stored in the system (uploaded files are not saved).
   ============================================================ */
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/config/timezone.php';
cgts_db_tz();
ini_set('display_errors', '0');
header('Content-Type: text/html; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'");

function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function th_dt(?string $dt): string {
    if (!$dt) return '-';
    $t = strtotime($dt);
    $m = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n', $t)];
    return date('j', $t) . " {$m} " . (date('Y', $t) + 543) . ' เวลา ' . date('H:i', $t) . ' น.';
}

$code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($_REQUEST['c'] ?? '')));
$doc = null; $error = ''; $check = null; $newer = false;

if ($code !== '') {
    if (!preg_match('/^[A-Z2-9]{16}$/', $code)) $error = 'The verification code format is incorrect.';
    else {
        try {
            $db = getDB();
            $q = $db->prepare("SELECT f.id, f.stored_name, f.signed_at, f.sha256, f.stamp_meta, u.display_name
                                 FROM case_files f LEFT JOIN users u ON u.id = f.signed_by
                                WHERE f.verify_code = ? AND f.kind = 'signed'");
            $q->execute([$code]);
            $doc = $q->fetch() ?: null;
            if (!$doc) $error = 'No document with this verification code was found in the system.';
            else {
                $n = $db->prepare("SELECT COUNT(*) FROM case_files WHERE source_file_id = ? AND kind = 'signed'");
                $n->execute([$doc['id']]);
                $newer = (int)$n->fetchColumn() > 0;
            }
            try {
                $db->prepare('INSERT INTO audit_log (user_id, action, target_id, detail, ip) VALUES (NULL, ?, ?, ?, ?)')
                   ->execute(['verify_lookup', $doc ? 'file:' . $doc['id'] : null, $code . ($doc ? '' : ' (ไม่พบ)'), $_SERVER['REMOTE_ADDR'] ?? null]);
            } catch (Throwable) {}
        } catch (Throwable) { $error = 'The verification system is temporarily unavailable.'; }
    }
}

// เทียบไฟล์ที่อัปโหลด (คำนวณ SHA-256 แล้วลบทิ้งทันที)
if ($doc && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $up = $_FILES['file'] ?? null;
    if (!$up || ($up['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($up['tmp_name'])) {
        $check = ['ok' => false, 'msg' => 'File upload failed, or the file exceeds the size limit.'];
    } else {
        $hash = hash_file('sha256', $up['tmp_name']);
        @unlink($up['tmp_name']);
        $check = hash_equals((string)$doc['sha256'], $hash)
            ? ['ok' => true, 'msg' => 'The file is byte-for-byte identical to the signed version stored in the system — it has not been altered since it was signed.', 'hash' => $hash]
            : ['ok' => false, 'msg' => 'The file does not match the saved signed version — it may have been modified, re-saved, or it could be a different document altogether.', 'hash' => $hash];
    }
}

$meta = $doc ? (json_decode((string)$doc['stamp_meta'], true) ?: []) : [];
$type = $doc ? (preg_match('/\.pdf$/i', (string)$doc['stored_name']) ? 'PDF' : 'picture') : '';
$fmt  = fn($c) => implode('-', str_split($c, 4));
?><!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Review signed documents</title>
<style>
  :root { --maroon:#7a1f2b; --ink:#1f1a1c; --muted:#6b6266; --line:#e6dfe1; --ok:#15803d; --danger:#b91c1c; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:"Sarabun","TH Sarabun New",Tahoma,sans-serif; background:#f6f2f3; color:var(--ink); font-size:16px; line-height:1.55; }
  .wrap { max-width:640px; margin:0 auto; padding:28px 16px 48px; }
  .brand { display:flex; align-items:center; gap:10px; color:var(--maroon); font-weight:700; font-size:18px; margin-bottom:18px; }
  .brand .dot { width:34px; height:34px; border-radius:9px; background:var(--maroon); color:#fff; display:flex; align-items:center; justify-content:center; font-size:18px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:14px; padding:20px 22px; margin-bottom:16px; box-shadow:0 1px 3px rgba(0,0,0,.04); }
  h1 { font-size:20px; margin:0 0 4px; } .muted { color:var(--muted); font-size:14px; }
  form.row { display:flex; gap:8px; margin-top:12px; flex-wrap:wrap; }
  input[type=text] { flex:1; min-width:200px; padding:10px 12px; border:1px solid var(--line); border-radius:9px; font:inherit; letter-spacing:.06em; text-transform:uppercase; }
  input[type=file] { flex:1; min-width:200px; font:inherit; font-size:14px; }
  button { padding:10px 18px; border:0; border-radius:9px; background:var(--maroon); color:#fff; font:inherit; font-weight:600; cursor:pointer; }
  .status { display:flex; gap:12px; align-items:flex-start; padding:14px 16px; border-radius:11px; margin-bottom:14px; }
  .status.ok { background:#ecfdf3; color:var(--ok); border:1px solid #bbf7d0; }
  .status.bad { background:#fef2f2; color:var(--danger); border:1px solid #fecaca; }
  .status.warn { background:#fffbeb; color:#92400e; border:1px solid #fde68a; }
  .status b { display:block; font-size:16.5px; }
  dl { display:grid; grid-template-columns:150px 1fr; gap:8px 14px; margin:0; font-size:15px; }
  dt { color:var(--muted); } dd { margin:0; word-break:break-all; }
  .mono { font-family:ui-monospace,Consolas,monospace; font-size:13px; }
  @media (max-width:520px) { dl { grid-template-columns:1fr; gap:2px; } dd { margin-bottom:8px; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="dot">✓</span> Verify electronically signed documents</div>

  <div class="card">
    <h1>Document Verification Code</h1>
    <div class="muted">Scan the QR code in the signature box, or enter the 16-character code printed below the QR code.</div>
    <form class="row" method="get" action="">
      <input type="text" name="c" value="<?= h($code ? $fmt($code) : '') ?>" placeholder="XXXX-XXXX-XXXX-XXXX" maxlength="24" autocomplete="off" required>
      <button type="submit">examine</button>
    </form>
  </div>

<?php if ($error): ?>
  <div class="status bad"><div><b><?= h($error) ?></b><span class="muted">Please double-check the code or contact the issuing authority.</span></div></div>
<?php elseif ($doc): ?>
  <div class="card">
    <div class="status ok"><div><b>This signed document was found in the system.</b>code <?= h($fmt($code)) ?></div></div>
<?php if ($newer): ?>
    <div class="status warn"><div><b>This version has already been signed.</b>There are additional signatories in a newer version — the copy you hold may not be the most recent one.</div></div>
<?php endif; ?>
    <dl>
      <dt>Signer</dt><dd><?= h($meta['signer_name'] ?? '' ?: ($doc['display_name'] ?? '-')) ?></dd>
<?php if (!empty($meta['signer_position'])): ?>
      <dt>position</dt><dd><?= h($meta['signer_position']) ?></dd>
<?php endif; ?>
      <dt>Signed on</dt><dd><?= h(th_dt($doc['signed_at'])) ?></dd>
      <dt>Document Type</dt><dd><?= h($type) ?><?= !empty($meta['version']) ? ' · Signed version number ' . (int)$meta['version'] : '' ?></dd>
<?php if (!empty($meta['digital']) && is_array($meta['digital'])): $dg = $meta['digital']; ?>
      <dt>Digital signature</dt><dd><?= h($dg['level'] ?? 'PAdES') ?> · <?= h($dg['subject_cn'] ?? '-') ?><?= ($dg['mode'] ?? '') === 'org' ? ' (Agency Digital Seal)' : '' ?>
        <div class="muted">Issued by <?= h($dg['issuer_cn'] ?? '-') ?><?= !empty($dg['self_signed']) ? 'Type Test Certificate - self-signed (Not issued by a certificate authority)' : '' ?></div>
        <?php if (!empty($dg['tsa_time'])): ?><div class="muted">Timestamp from TSA: <?= h(th_dt($dg['tsa_time'])) ?></div><?php endif; ?>
        <div class="muted">You can also check signatures in a file using Adobe Acrobat Reader (Signatures panel).</div></dd>
<?php endif; ?>
      <dt>SHA-256</dt><dd class="mono"><?= h($doc['sha256']) ?></dd>
    </dl>
  </div>

  <div class="card">
    <h1 style="font-size:17px">Compare the received files</h1>
    <div class="muted">Select the received file to verify whether it matches the version signed in the system — the system calculates the SHA-256 hash and immediately deletes the file; it is not stored.</div>
<?php if ($check): ?>
    <div class="status <?= $check['ok'] ? 'ok' : 'bad' ?>" style="margin-top:12px"><div><b><?= $check['ok'] ? 'corresponding' : 'Do not match' ?></b><?= h($check['msg']) ?>
      <?php if (!empty($check['hash'])): ?><div class="mono" style="margin-top:4px;color:var(--muted)">ไฟล์ที่ตรวจ: <?= h($check['hash']) ?></div><?php endif; ?></div></div>
<?php endif; ?>
    <form class="row" method="post" enctype="multipart/form-data" action="?c=<?= h($code) ?>">
      <input type="file" name="file" accept=".pdf,image/*" required>
      <button type="submit">Compare files</button>
    </form>
  </div>
  <div class="muted" style="text-align:center">Electronic Signatures under the Electronic Transactions Act — Pilot System</div>
<?php endif; ?>
</div>
</body>
</html>
