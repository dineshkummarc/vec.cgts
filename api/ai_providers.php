<?php
/* ============================================================
   api/ai_providers.php — ตั้งค่าการเชื่อมต่อ LLM (admin เท่านั้น)
   GET                         รายการผู้ให้บริการ (ไม่ส่ง api_key)
   POST                        เพิ่ม
   PATCH  ?id=                 แก้ไข (api_key ว่าง = คงค่าเดิม, clear_key=true = ลบคีย์)
   DELETE ?id=                 ลบ
   POST   ?action=test[&id=]   ทดสอบการเชื่อมต่อ + ดึงรายชื่อโมเดล (body = ค่าในฟอร์มที่ยังไม่บันทึกก็ได้)
   POST   ?action=ping&id=     ส่งข้อความทดสอบไปยังโมเดล {model}
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_ai.php';

$auth = require_auth();
if ($auth['role'] !== 'admin') err('เฉพาะผู้ดูแลระบบ', 403);
session_write_close();

$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$id     = (int)($_GET['id'] ?? 0);
$body   = json_decode(file_get_contents('php://input'), true) ?: [];

function aip_get(PDO $db, int $id): array {
    $s = $db->prepare('SELECT * FROM ai_providers WHERE id = ?');
    $s->execute([$id]);
    $r = $s->fetch();
    if (!$r) err('ไม่พบการเชื่อมต่อ', 404);
    return $r;
}

/** ตรวจ/ทำความสะอาดค่าจากฟอร์ม */
function aip_clean(array $b, bool $partial): array {
    $out = [];
    if (!$partial || array_key_exists('name', $b)) {
        $n = trim((string)($b['name'] ?? ''));
        if ($n === '') err('กรุณาระบุชื่อการเชื่อมต่อ');
        $out['name'] = mb_substr($n, 0, 100);
    }
    if (!$partial || array_key_exists('type', $b)) {
        $t = (string)($b['type'] ?? 'openai');
        if (!in_array($t, ['openai', 'gemini'], true)) err('ชนิดการเชื่อมต่อไม่ถูกต้อง');
        $out['type'] = $t;
    }
    if (!$partial || array_key_exists('base_url', $b)) {
        $u = rtrim(trim((string)($b['base_url'] ?? '')), '/');
        if ($u === '' && ($b['type'] ?? '') === 'gemini') $u = AI_GEMINI_BASE;
        if (!preg_match('#^https?://[^\s/]+#i', $u)) err('Base URL ต้องขึ้นต้นด้วย http:// หรือ https://');
        $out['base_url'] = mb_substr($u, 0, 300);
    }
    if (array_key_exists('extra_headers', $b)) $out['extra_headers'] = mb_substr((string)$b['extra_headers'], 0, 2000) ?: null;
    if (array_key_exists('active', $b))         $out['active'] = $b['active'] ? 1 : 0;
    if (array_key_exists('supports_tools', $b)) $out['supports_tools'] = $b['supports_tools'] ? 1 : 0;
    if (array_key_exists('sort_order', $b))     $out['sort_order'] = (int)$b['sort_order'];
    if (array_key_exists('enabled_models', $b)) {
        $m = array_values(array_unique(array_filter(array_map(fn($x) => mb_substr(trim((string)$x), 0, 200), (array)$b['enabled_models']), fn($x) => $x !== '')));
        $out['enabled_models'] = json_encode(array_slice($m, 0, 200), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    if (array_key_exists('model_caps', $b)) {
        $caps = [];
        foreach ((array)$b['model_caps'] as $m => $c) {
            $m = mb_substr(trim((string)$m), 0, 200);
            if ($m !== '' && in_array($c, AI_CAPS, true)) $caps[$m] = $c;
        }
        $out['model_caps'] = $caps ? json_encode(array_slice($caps, 0, 200, true), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    }
    if (array_key_exists('default_model', $b)) $out['default_model'] = mb_substr(trim((string)$b['default_model']), 0, 200) ?: null;
    if (!empty($b['clear_key'])) $out['api_key'] = null;
    elseif (isset($b['api_key']) && trim((string)$b['api_key']) !== '') $out['api_key'] = ai_encrypt(trim((string)$b['api_key']));
    return $out;
}

/* ---------- ทดสอบการเชื่อมต่อ ---------- */
if ($method === 'POST' && $action === 'test') {
    $saved = $id ? aip_get($db, $id) : [];
    $p = array_merge($saved, array_intersect_key($body, array_flip(['type', 'base_url', 'extra_headers'])));
    if (($p['type'] ?? '') === 'gemini' && trim((string)($p['base_url'] ?? '')) === '') $p['base_url'] = AI_GEMINI_BASE;
    $key = trim((string)($body['api_key'] ?? '')) ?: ai_decrypt($saved['api_key'] ?? '');
    [$ok, $models, $msg] = ai_list_models($p, $key);
    if ($id) {
        $sets = 'last_test_at = NOW(), last_test_ok = ?, last_test_msg = ?';
        $params = [$ok ? 1 : 0, mb_substr($msg, 0, 500)];
        if ($ok) { $sets .= ', available_models = ?'; $params[] = json_encode($models, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }
        $params[] = $id;
        $db->prepare("UPDATE ai_providers SET {$sets} WHERE id = ?")->execute($params);
    }
    audit('ai_provider_test', $id ? (string)$id : null, ($ok ? 'ok' : 'fail') . ' ' . mb_substr($msg, 0, 200));
    json_out(['ok' => $ok, 'models' => $models, 'msg' => $msg]);
}

/* ---------- ทดสอบโมเดล ---------- */
if ($method === 'POST' && $action === 'ping') {
    $p = aip_get($db, $id);
    $model = trim((string)($body['model'] ?? ''));
    if ($model === '') err('กรุณาเลือกโมเดล');
    $t0 = microtime(true);
    if (ai_model_cap($p, $model) === 'ocr') {
        // โมเดล OCR: ส่งรูปข้อความทดสอบ (PNG 1 บรรทัด) ให้ถอด
        $r = ai_ocr_call(['prov' => $p, 'key' => ai_decrypt($p['api_key']), 'model' => $model], 'data:image/png;base64,' . AI_OCR_TEST_PNG);
        $r = $r['ok'] ? ['ok' => true, 'message' => ['content' => 'OCR: ' . $r['text']]] : $r;
    } else
    $r = ai_chat_call($p, ai_decrypt($p['api_key']), $model,
        [['role' => 'user', 'content' => 'ตอบกลับสั้น ๆ ว่า "พร้อมใช้งาน"']], [], ['max_tokens' => 50]);
    $ms = (int)round((microtime(true) - $t0) * 1000);
    audit('ai_provider_ping', (string)$id, ($r['ok'] ? 'ok ' : 'fail ') . $model);
    json_out($r['ok']
        ? ['ok' => true, 'reply' => mb_substr($r['message']['content'], 0, 300), 'ms' => $ms]
        : ['ok' => false, 'msg' => $r['error'], 'ms' => $ms]);
}

if ($method === 'GET') {
    $rows = $db->query('SELECT * FROM ai_providers ORDER BY sort_order, id')->fetchAll();
    json_out(array_map(fn($r) => ai_provider_public($r, true), $rows));
}

if ($method === 'POST') {
    $d = aip_clean($body, false);
    $cols = array_keys($d);
    $db->prepare('INSERT INTO ai_providers (`' . implode('`,`', $cols) . '`) VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')')
       ->execute(array_values($d));
    $newId = (int)$db->lastInsertId();
    audit('ai_provider_create', (string)$newId, $d['name'] . ' (' . $d['base_url'] . ')');
    json_out(ai_provider_public(aip_get($db, $newId), true), 201);
}

if ($method === 'PATCH') {
    aip_get($db, $id);
    $d = aip_clean($body, true);
    if ($d) {
        $sets = implode(', ', array_map(fn($c) => "`{$c}` = ?", array_keys($d)));
        $db->prepare("UPDATE ai_providers SET {$sets} WHERE id = ?")->execute([...array_values($d), $id]);
    }
    $changed = array_keys($d);
    audit('ai_provider_update', (string)$id, implode(',', array_map(fn($c) => $c === 'api_key' ? 'api_key(changed)' : $c, $changed)));
    json_out(ai_provider_public(aip_get($db, $id), true));
}

if ($method === 'DELETE') {
    $p = aip_get($db, $id);
    $db->prepare('DELETE FROM ai_providers WHERE id = ?')->execute([$id]);
    audit('ai_provider_delete', (string)$id, $p['name']);
    json_out(['ok' => true]);
}

err('Method not allowed', 405);
