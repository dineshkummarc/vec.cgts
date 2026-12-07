<?php
/* ============================================================
   api/_ai.php — ฟังก์ชันร่วมของผู้ช่วย AI
   - เข้ารหัส/ถอดรหัส API key (คีย์อยู่ใน config/ai_secret.key — ไม่อยู่ในฐานข้อมูล)
   - เรียก LLM แบบ OpenAI-compatible (OpenRouter, ThaiLLM, Gemini ผ่าน /v1beta/openai, vLLM, Ollama ฯลฯ)
   - นิยามเครื่องมือ (tool) ที่ผู้ช่วยเรียกได้ — ตัวเครื่องมือรันในเบราว์เซอร์ผ่าน API เดิมของระบบ
     จึงผ่าน require_auth และสิทธิ์ของผู้ใช้ที่ล็อกอินอยู่ทุกครั้ง (เซิร์ฟเวอร์ไม่อ่านข้อมูลแทนผู้ใช้)
   ============================================================ */

const AI_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';

/* ---------- เข้ารหัส API key ---------- */
function ai_secret(): ?string {
    static $k = false;
    if ($k !== false) return $k;
    $f = __DIR__ . '/../config/ai_secret.key';
    if (is_file($f)) {
        $raw = trim((string)@file_get_contents($f));
        if (strlen($raw) >= 32) return $k = hash('sha256', $raw, true);
    }
    $raw = bin2hex(random_bytes(32));
    if (@file_put_contents($f, $raw) !== false) { @chmod($f, 0600); return $k = hash('sha256', $raw, true); }
    return $k = null; // เขียนไฟล์ไม่ได้ → เก็บแบบไม่เข้ารหัส
}

function ai_encrypt(string $plain): string {
    if ($plain === '') return '';
    $key = ai_secret();
    if (!$key || !function_exists('openssl_encrypt')) return 'plain:' . $plain;
    $iv = random_bytes(12); $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    return 'enc1:' . base64_encode($iv . $tag . $ct);
}

function ai_decrypt(?string $stored): string {
    if (!$stored) return '';
    if (str_starts_with($stored, 'plain:')) return substr($stored, 6);
    if (!str_starts_with($stored, 'enc1:')) return $stored;
    $key = ai_secret();
    $bin = base64_decode(substr($stored, 5), true);
    if (!$key || $bin === false || strlen($bin) < 29) return '';
    $out = openssl_decrypt(substr($bin, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($bin, 0, 12), substr($bin, 12, 16));
    return $out === false ? '' : $out;
}

/* ---------- ผู้ให้บริการ ---------- */
function ai_base_url(array $p): string {
    $b = trim((string)($p['base_url'] ?? ''));
    if ($b === '' && ($p['type'] ?? '') === 'gemini') $b = AI_GEMINI_BASE;
    return rtrim($b, '/');
}

function ai_headers(array $p, string $apiKey): array {
    $h = ['Content-Type: application/json', 'Accept: application/json'];
    if ($apiKey !== '') $h[] = 'Authorization: Bearer ' . $apiKey;
    if (str_contains(ai_base_url($p), 'openrouter.ai')) {
        $h[] = 'X-Title: CGTS';
    }
    foreach (preg_split('/\r?\n/', (string)($p['extra_headers'] ?? '')) as $line) {
        $line = trim($line);
        if ($line === '' || !str_contains($line, ':')) continue;
        [$n, $v] = array_map('trim', explode(':', $line, 2));
        if (!preg_match('/^[A-Za-z0-9-]+$/', $n)) continue;
        $h[] = $n . ': ' . str_replace('{API_KEY}', $apiKey, $v);
    }
    return $h;
}

/** HTTP request → [status, body, curlError] */
function ai_http(string $method, string $url, array $headers, ?string $body = null, int $timeout = 60): array {
    if (!preg_match('#^https?://#i', $url)) return [0, '', 'URL ต้องขึ้นต้นด้วย http:// หรือ https://'];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST  => $method,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS      => 3,
            CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
        ]);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $res = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $e = $res === false ? curl_error($ch) : '';
        curl_close($ch);
        return [$code, $res === false ? '' : (string)$res, $e];
    }
    $ctx = stream_context_create(['http' => [
        'method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body ?? '',
        'timeout' => $timeout, 'ignore_errors' => true,
    ]]);
    $res = @file_get_contents($url, false, $ctx);
    $code = 0;
    foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d+)#', $h, $m)) $code = (int)$m[1];
    return [$code, $res === false ? '' : $res, $res === false ? 'เชื่อมto ไม่ได้' : ''];
}

/** ข้อความ error ที่อ่านได้จาก response ของผู้ให้บริการ */
function ai_err_text(int $code, string $body, string $curlErr): string {
    if ($curlErr) return 'เชื่อมto ไม่ได้: ' . $curlErr;
    $j = json_decode($body, true);
    $m = '';
    if (is_array($j)) {
        $e = $j['error'] ?? $j['detail'] ?? $j['message'] ?? null;
        if (is_array($e)) $e = $e['message'] ?? json_encode($e, JSON_UNESCAPED_UNICODE);
        if (is_array($j) && isset($j[0]['error']['message'])) $e = $j[0]['error']['message'];
        $m = (string)$e;
    }
    if ($m === '') $m = mb_substr(trim(strip_tags($body)), 0, 200);
    return "HTTP {$code}" . ($m !== '' ? " — {$m}" : '');
}

/** รายชื่อโมเดลจาก {base}/models → [ok, models[{id,name}], msg] */
function ai_list_models(array $p, string $apiKey): array {
    [$code, $body, $e] = ai_http('GET', ai_base_url($p) . '/models', ai_headers($p, $apiKey), null, 25);
    if ($e || $code < 200 || $code >= 300) return [false, [], ai_err_text($code, $body, $e)];
    $j = json_decode($body, true);
    $rows = $j['data'] ?? $j['models'] ?? (array_is_list((array)$j) ? $j : []);
    $out = [];
    foreach ((array)$rows as $r) {
        $id = is_array($r) ? ($r['id'] ?? $r['name'] ?? $r['model'] ?? '') : (string)$r;
        if ($id === '') continue;
        if (($p['type'] ?? '') === 'gemini') $id = preg_replace('#^models/#', '', $id);
        $name = is_array($r) ? ($r['name'] ?? $r['display_name'] ?? $r['displayName'] ?? '') : '';
        if ($name === $id || str_starts_with((string)$name, 'models/')) $name = '';
        $out[$id] = ['id' => $id, 'name' => (string)$name];
    }
    ksort($out, SORT_NATURAL | SORT_FLAG_CASE);
    $out = array_values($out);
    if (!$out) return [false, [], 'เชื่อมto ได้ แต่ไม่พบรายชื่อโมเดล'];
    return [true, $out, 'Successfully connected — พบ ' . count($out) . ' โมเดล'];
}

/**
 * เรียก chat/completions → ['ok'=>bool, 'message'=>['content'=>, 'tool_calls'=>[]], 'error'=>, 'tools_dropped'=>bool, 'usage'=>]
 * ถ้าโมเดลไม่รองรับ tools (HTTP 4xx) จะลองใหม่โดยไม่ส่ง tools อัตโนมัติ
 */
/**
 * โหมดเครื่องมือแบบข้อความ — ใช้เมื่อโมเดล/เซิร์ฟเวอร์ไม่รองรับ tool calling ของ API
 * (เช่น vLLM ที่ไม่ได้เปิด tool parser): อธิบายเครื่องมือใน system prompt ให้โมเดลตอบเป็น
 * <tool_call>{"name":..,"arguments":{..}}</tool_call> แล้วแปลงข้อความ tool/tool_calls เดิมเป็นข้อความธรรมดา
 */
function ai_text_tool_messages(array $messages, array $tools): array {
    $lines = [];
    foreach ($tools as $t) {
        $f = $t['function'] ?? [];
        $props = (array)($f['parameters']['properties'] ?? []);
        $args = [];
        foreach ($props as $k => $d) {
            $d = (array)$d;
            $args[] = $k . (isset($d['enum']) ? '(' . implode('|', array_slice((array)$d['enum'], 0, 12)) . ')' : '') . ': ' . mb_substr((string)($d['description'] ?? ($d['type'] ?? '')), 0, 80);
        }
        $lines[] = '- ' . $f['name'] . ' — ' . mb_substr((string)$f['description'], 0, 220) . ($args ? "\n    อาร์กิวเมนต์: " . implode('; ', $args) : '');
    }
    $guide = "\n\n## เครื่องมือ (เรียกได้จริง — ใช้ข้อมูลจริงในระบบด้วยสิทธิ์ของผู้ใช้)\n" . implode("\n", $lines)
           . "\n\nวิธีเรียกเครื่องมือ: ตอบเฉพาะบรรทัดนี้ (ไม่ต้องมีข้อความอื่น) แล้วระบบจะส่งผลลัพธ์กลับมาให้\n"
           . "<tool_call>{\"name\": \"ชื่อเครื่องมือ\", \"arguments\": {...}}</tool_call>\n"
           . "เมื่อได้ผลแล้วจึงตอบผู้ใช้ — ห้ามบอกผู้ใช้ว่าไม่มีสิทธิ์หรือเรียกข้อมูลไม่ได้ ถ้ายังไม่ได้ลองเรียกเครื่องมือ";
    $out = [];
    foreach ($messages as $m) {
        if (($m['role'] ?? '') === 'system' && !$out) { $m['content'] .= $guide; $out[] = $m; continue; }
        if (($m['role'] ?? '') === 'tool') { $out[] = ['role' => 'user', 'content' => "[ผลจากเครื่องมือ]\n" . $m['content']]; continue; }
        if (($m['role'] ?? '') === 'assistant') {
            $c = (string)($m['content'] ?? '');
            foreach ((array)($m['tool_calls'] ?? []) as $tc) {
                $c .= "\n<tool_call>" . json_encode(['name' => $tc['function']['name'] ?? '', 'arguments' => json_decode($tc['function']['arguments'] ?? '{}', true) ?: (object)[]], JSON_UNESCAPED_UNICODE) . "</tool_call>";
            }
            $out[] = ['role' => 'assistant', 'content' => trim($c)]; continue;
        }
        $out[] = $m;
    }
    if (!$out || ($out[0]['role'] ?? '') !== 'system') array_unshift($out, ['role' => 'system', 'content' => trim($guide)]);
    return $out;
}

/** ดึง <tool_call>{...}</tool_call> (รูปแบบ Qwen/Hermes) ที่โมเดลเขียนไว้ในข้อความ → [calls, ข้อความที่เหลือ] */
function ai_parse_text_tool_calls(string $content, array $tools): array {
    $names = array_map(fn($t) => $t['function']['name'] ?? '', $tools);
    $calls = [];
    $rest = preg_replace_callback('#<tool_call>\s*(.*?)\s*</tool_call>#s', function ($m) use (&$calls, $names) {
        $j = ai_extract_json($m[1]);
        if (!$j || !in_array($j['name'] ?? '', $names, true)) return $m[0];
        $args = $j['arguments'] ?? ($j['parameters'] ?? []);
        $calls[] = ['id' => 'call_t' . count($calls) . '_' . bin2hex(random_bytes(3)), 'type' => 'function',
                    'function' => ['name' => $j['name'], 'arguments' => is_string($args) ? $args : json_encode($args ?: (object)[], JSON_UNESCAPED_UNICODE)]];
        return '';
    }, $content);
    return [$calls, trim((string)$rest)];
}

function ai_chat_call(array $p, string $apiKey, string $model, array $messages, array $tools = [], array $opts = []): array {
    $payload = ['model' => $model, 'messages' => $messages, 'temperature' => $opts['temperature'] ?? 0.3];
    if (!empty($opts['max_tokens'])) $payload['max_tokens'] = (int)$opts['max_tokens'];
    $useTools = $tools && (int)($p['supports_tools'] ?? 1) === 1;
    $dropped = false;
    for ($attempt = 0; $attempt < 2; $attempt++) {
        $body = $payload;
        if ($useTools) { $body['tools'] = $tools; $body['tool_choice'] = 'auto'; }
        elseif ($tools) $body['messages'] = ai_text_tool_messages($messages, $tools);   // เครื่องมือแบบข้อความ
        [$code, $res, $e] = ai_http('POST', ai_base_url($p) . '/chat/completions', ai_headers($p, $apiKey),
            json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 120);
        if (!$e && $code >= 200 && $code < 300) {
            $j = json_decode($res, true);
            $msg = $j['choices'][0]['message'] ?? null;
            if (!is_array($msg)) return ['ok' => false, 'error' => 'รูปแบบคำตอบจากผู้ให้บริการไม่ถูกต้อง'];
            $content = $msg['content'] ?? '';
            if (is_array($content)) $content = implode('', array_map(fn($c) => is_array($c) ? ($c['text'] ?? '') : (string)$c, $content));
            $calls = [];
            foreach ((array)($msg['tool_calls'] ?? []) as $i => $tc) {
                $fn = $tc['function'] ?? [];
                if (empty($fn['name'])) continue;
                $args = $fn['arguments'] ?? '{}';
                if (!is_string($args)) $args = json_encode($args, JSON_UNESCAPED_UNICODE);
                $calls[] = ['id' => (string)($tc['id'] ?? ('call_' . $i . '_' . bin2hex(random_bytes(3)))), 'type' => 'function',
                            'function' => ['name' => (string)$fn['name'], 'arguments' => $args]];
            }
            // ตัด <think>…</think> ของโมเดลแนว reasoning ออกจากคำตอบ
            $content = trim(preg_replace('#<think>.*?</think>#s', '', (string)$content));
            // โมเดลบางตัว (Qwen ฯลฯ) เขียน <tool_call> ไว้ในข้อความแทนการใช้ tool_calls ของ API
            if (!$calls && $tools && str_contains($content, '<tool_call>')) [$calls, $content] = ai_parse_text_tool_calls($content, $tools);
            return ['ok' => true, 'message' => ['content' => $content, 'tool_calls' => $calls],
                    'tools_dropped' => $dropped, 'usage' => $j['usage'] ?? null];
        }
        if ($useTools && !$e && $code >= 400 && $code < 500 && $code !== 401 && $code !== 403 && $code !== 429) {
            $useTools = false; $dropped = true; continue;
        }
        return ['ok' => false, 'error' => ai_err_text($code, $res, $e)];
    }
    return ['ok' => false, 'error' => 'เรียกโมเดลไม่สำเร็จ'];
}

/** ดึง JSON object ก้อนแรกจากข้อความ (รองรับ ```json fences) */
function ai_extract_json(string $text): ?array {
    $t = trim($text);
    if (preg_match('/```(?:json)?\s*(.*?)```/s', $t, $m)) $t = trim($m[1]);
    $j = json_decode($t, true);
    if (is_array($j)) return $j;
    $a = strpos($t, '{'); $b = strrpos($t, '}');
    if ($a !== false && $b > $a) { $j = json_decode(substr($t, $a, $b - $a + 1), true); if (is_array($j)) return $j; }
    return null;
}

/* ---------- ความสามารถของโมเดล ----------
   chat   = สนทนา/วิเคราะห์ข้อความอย่างเดียว
   vision = สนทนา + อ่านรูปภาพได้ (multimodal)
   ocr    = แปลงรูปเอกสารเป็นข้อความเท่านั้น (เช่น typhoon-ocr) — ไม่ใช้สนทนา แต่ระบบใช้อ่านไฟล์แนบให้โมเดลแชต */
const AI_CAPS = ['chat', 'vision', 'ocr'];
/** รูปทดสอบ OCR (ข้อความ "HELLO CGTS 2569") ใช้กับปุ่มทดสอบโมเดล */
const AI_OCR_TEST_PNG = 'iVBORw0KGgoAAAANSUhEUgAAALQAAAAoCAIAAADYC0ddAAAACXBIWXMAAA7EAAAOxAGVKw4bAAABnUlEQVR4nO3a0XKDIBCFYej0/V/ZXjjNMLBnWQgqyfzfVUeEbvQgxDYfx5EAy8/TBWBfhAMS4YBEOCARDkiEAxLhgEQ4IBEOSIQDEuGARDggEQ5IhAPSb+SknHNKqfzj/uvI+UPlPLPt5QxonlCOFq/T7Gg2mcU7rcFKzOKdC+X06jZdKhSOrrUVl9HJOeecI+NXgSs7qqbqzpnpL49EKvGLV92dXnNXY4ntlpXqrvhTXPVKzZStmiaub6TXkuKdjAYHXGXNk2NP9/+TW/wJ55+8yb/nDYTDCexTi+J1zu2Us4mJMNcmZ4Foc/Mq4+ZnxmkgHN393UeITFzzhNH13lksUnPXk85NGVP1DeAi2+05rnZPjrtfx1rOxuL4t7TGvm8Ox80P4er3mg+e6dEesV04qnkTnILtbKuWj9FL/Oa9bAt2Plf3I49ejVVmXiGUR7ovwUabyvHb45E6uwO2Y6q57lQYKaDtOPem66n9/n1vVPBxtltWsA/CAYlwQCIckAgHJMIBiXBAIhyQCAckwgGJcEAiHJAIByTCAekPciBEYV2z6VUAAAAASUVORK5CYII=';

/** เดาความสามารถจากชื่อโมเดล (ใช้เมื่อผู้ดูแลยังไม่ได้ระบุ) */
function ai_guess_cap(string $model): string {
    $m = strtolower($model);
    if (preg_match('/ocr/', $m)) return 'ocr';
    if (preg_match('/vision|[-_.\/]vl\b|\bvl[-_.]|-vl-|gpt-4o|gpt-4\.1|gpt-5|chatgpt-4o|\bo[34]\b|gemini|gemma-?3|claude|llava|pixtral|llama-?4|llama-3\.2-(11|90)b|internvl|minicpm-v|molmo|phi-?[34].*vision|mistral-(small|medium)-3|grok-(2-vision|4)|typhoon.*vision/', $m)) return 'vision';
    return 'chat';
}

/** ความสามารถที่ใช้จริงของ model ใน provider (ค่าที่ผู้ดูแลตั้ง > เดาจากชื่อ) */
function ai_model_cap(array $p, string $model): string {
    $caps = json_decode((string)($p['model_caps'] ?? ''), true);
    $c = is_array($caps) ? ($caps[$model] ?? '') : '';
    return in_array($c, AI_CAPS, true) ? $c : ai_guess_cap($model);
}

/** หาโมเดล OCR ที่เปิดใช้งาน (เลือก provider เดียวกันก่อน) → ['prov'=>row, 'model'=>id, 'key'=>apiKey] | null */
function ai_find_ocr(PDO $db, ?array $prefer = null): ?array {
    try { $rows = $db->query('SELECT * FROM ai_providers WHERE active = 1 ORDER BY sort_order, id')->fetchAll(); }
    catch (Throwable) { return null; }
    if ($prefer) usort($rows, fn($a, $b) => ((int)$b['id'] === (int)$prefer['id']) <=> ((int)$a['id'] === (int)$prefer['id']));
    foreach ($rows as $r) {
        foreach ((json_decode((string)$r['enabled_models'], true) ?: []) as $m) {
            if (is_string($m) && ai_model_cap($r, $m) === 'ocr') return ['prov' => $r, 'model' => $m, 'key' => ai_decrypt($r['api_key'])];
        }
    }
    return null;
}

/** ส่งรูป/PDF (data URL) ให้โมเดล OCR → ['ok'=>bool, 'text'=>..., 'error'=>...] */
function ai_ocr_call(array $ocr, string $dataUrl): array {
    $prompt = 'อ่านและถอดข้อความทั้งหมดจากเอกสารนี้ให้ครบถ้วนตามต้นฉบับ (ภาษาไทย/อังกฤษ) รักษาลำดับ หัวsubject ย่อหน้า และตารางไว้ในรูปแบบ markdown — ตอบเฉพาะข้อความที่ถอดได้ ไม่ต้องอธิบายเพิ่ม';
    $r = ai_chat_call($ocr['prov'], $ocr['key'], $ocr['model'], [['role' => 'user', 'content' => [
        ['type' => 'text', 'text' => $prompt],
        ['type' => 'image_url', 'image_url' => ['url' => $dataUrl]],
    ]]], [], ['temperature' => 0, 'max_tokens' => 4096]);
    if (!$r['ok']) return ['ok' => false, 'error' => $r['error']];
    $t = trim((string)$r['message']['content']);
    // บางโมเดล (เช่น typhoon-ocr) ตอบเป็น JSON {"natural_text": "..."}
    if ($t !== '' && $t[0] === '{') { $j = json_decode($t, true); if (is_array($j) && isset($j['natural_text'])) $t = trim((string)$j['natural_text']); }
    return $t === '' ? ['ok' => false, 'error' => 'ไม่พบข้อความ'] : ['ok' => true, 'text' => $t];
}

/** แปลงแถว ai_providers → ข้อมูลที่ส่งให้เบราว์เซอร์ได้ (ไม่มี api_key) */
function ai_provider_public(array $r, bool $admin = false): array {
    $enabled = json_decode((string)($r['enabled_models'] ?? ''), true) ?: [];
    $out = [
        'id' => (int)$r['id'], 'name' => $r['name'], 'type' => $r['type'],
        'supports_tools' => (int)$r['supports_tools'] === 1,
        'enabled_models' => array_values(array_filter($enabled, 'is_string')),
        'default_model'  => $r['default_model'] ?: null,
    ];
    $caps = [];
    foreach ($out['enabled_models'] as $m) $caps[$m] = ai_model_cap($r, $m);
    $out['model_caps'] = (object)$caps;
    if ($admin) {
        $key = ai_decrypt($r['api_key'] ?? '');
        $out += [
            'base_url' => $r['base_url'], 'extra_headers' => (string)($r['extra_headers'] ?? ''),
            'active' => (int)$r['active'] === 1, 'sort_order' => (int)$r['sort_order'],
            'has_key' => $key !== '', 'key_hint' => $key !== '' ? '••••' . mb_substr($key, -4) : '',
            'key_unreadable' => !empty($r['api_key']) && $key === '',
            'available_models' => json_decode((string)($r['available_models'] ?? ''), true) ?: [],
            'last_test_at' => $r['last_test_at'], 'last_test_ok' => $r['last_test_ok'] === null ? null : (int)$r['last_test_ok'] === 1,
            'last_test_msg' => $r['last_test_msg'],
        ];
    }
    return $out;
}

/* ---------- นิยามเครื่องมือ (รันฝั่งเบราว์เซอร์ผ่าน api{} เดิม) ---------- */
function ai_tool(string $name, string $desc, array $props = [], array $required = []): array {
    return ['type' => 'function', 'function' => [
        'name' => $name, 'description' => $desc,
        'parameters' => ['type' => 'object', 'properties' => (object)$props, 'required' => $required],
    ]];
}

/**
 * เครื่องมือที่ผู้ช่วยเรียกได้ตามบทบาท
 * $ctx: ['pages'=>[{v,l}], 'form'=>{id,title,fields[]}|null]
 */
function ai_tool_defs(string $role, array $ctx): array {
    $s = fn($d, $extra = []) => ['type' => 'string', 'description' => $d] + $extra;
    $tools = [
        ai_tool('search_cases', 'ค้นหาsubject/สำนวนที่ผู้ใช้มีสิทธิ์เห็น (ตามบทบาท) ด้วยคำค้น สถานะ หรือเลขหนังสือเดิม คืนรายการย่อ',
            ['query' => $s('คำค้น เช่น หัวข้อ ชื่อหน่วยงาน รหัสsubject เลขหนังสือเดิม'),
             'status' => $s('สถานะ', ['enum' => ['received','screening','rejected','case','assigned','investigating','reporting','closed']]),
             'overdue_only' => ['type' => 'boolean', 'description' => 'เฉพาะsubjectที่เกินกำหนด SLA'],
             'limit' => ['type' => 'integer', 'description' => 'จำนวนสูงสุด (ค่าเริ่มต้น 15)']]),
        ai_tool('get_case', 'อ่านรายละเอียดsubject/สำนวนหนึ่งsubject (ขั้นตอน SLA ผู้รับผิดชอบ ไฟล์แนบ)', ['case_id' => $s('รหัสsubject เช่น CMP-2569-0001')], ['case_id']),
        ai_tool('get_case_memos', 'อ่านข้อความเกษียน/บันทึกสั่งการทุกขั้นตอนของสำนวน', ['case_id' => $s('รหัสsubject')], ['case_id']),
        ai_tool('case_statistics', 'สรุปจำนวนsubjectที่ผู้ใช้เห็น แยกตามสถานะ กลุ่มงาน ความเร่งด่วน และจำนวนที่เกิน SLA'),
        ai_tool('list_officers', 'รายชื่อบุคลากร/เจ้าหน้าที่ที่ปฏิบัติงานอยู่ พร้อมกลุ่มงานและภาระงาน (จำนวนsubjectในมือ)', ['group' => $s('กรองตามชื่อกลุ่มงาน (ไม่บังคับ)')]),
        ai_tool('list_groups', 'รายชื่อกลุ่มงานในระบบ'),
        ai_tool('list_circulars', 'รายการหนังสือเวียน (ค้นหาได้)', ['query' => $s('คำค้น (ไม่บังคับ)')]),
        ai_tool('list_notifications', 'การแจ้งเตือนล่าสุดของผู้ใช้', ['unread_only' => ['type' => 'boolean']]),
        ai_tool('get_sla_steps', 'ขั้นตอนและระยะเวลา SLA มาตรฐานของระบบ'),
        ai_tool('list_todos', 'รายการที่ต้องทำ (to-do) ของผู้ใช้'),
        ai_tool('create_todo', 'เพิ่มรายการที่ต้องทำให้ผู้ใช้ (ระบบจะถามยืนยันจากผู้ใช้ก่อนบันทึก)', ['title' => $s('ชื่องาน'), 'detail' => $s('รายละเอียด (ไม่บังคับ)')], ['title']),
        ai_tool('open_case', 'เปิดหน้ารายละเอียดsubjectให้ผู้ใช้ดู', ['case_id' => $s('รหัสsubject')], ['case_id']),
    ];
    if (in_array($role, ['dir_legal','dir_legal2','dir_legal3', 'dir_admin', 'admin'], true)) {
        $tools[] = ai_tool('list_pending_proposals', 'ข้อเสนอมอบหมายsubjectที่รอผู้อำนวยการพิจารณา');
    }
    if ($role === 'admin') {
        /* ข้อมูลทดสอบ — สำนวนทดสอบมีเลขลงท้าย -TEST และชื่อมี "(ทดสอบ)" ไม่นับเลขปนกับข้อมูลจริง */
        $tools[] = ai_tool('create_test_cases', 'สร้างสำนวนจำลองเพื่อทดสอบระบบ (เฉพาะผู้ดูแลระบบ) ครั้งละไม่เกิน 20 subject — ระบบออกเลขทดสอบลงท้าย -TEST และเติม "(ทดสอบ)" ในชื่อsubjectให้เอง ระบบจะถามยืนยันจากผู้ใช้ก่อนสร้าง',
            ['cases' => ['type' => 'array', 'description' => 'รายการสำนวนจำลอง (สมมติข้อมูลให้สมจริงแต่ห้ามใช้ชื่อบุคคลจริง)', 'items' => ['type' => 'object', 'properties' => [
                'subject'  => $s('ชื่อsubject'),
                'track'    => $s('สายงาน', ['enum' => ['discipline', 'legal', 'general']]),
                'cat'      => $s('หมวดงาน (ไม่บังคับ)'),
                'priority' => $s('ชั้นความเร็ว', ['enum' => ['ปกติ', 'ด่วน', 'ด่วนมาก', 'ด่วนที่สุด']]),
                'agency'   => $s('หน่วยงานที่ส่งsubject (ไม่บังคับ)'),
                'detail'   => $s('รายละเอียดsubject (ไม่บังคับ)'),
                'status'   => $s('สถานะเริ่มต้น (ไม่บังคับ ค่าเริ่มต้น received)', ['enum' => ['received','screening','case','assigned','investigating','reporting','closed']]),
            ], 'required' => ['subject', 'track']]]], ['cases']);
        $tools[] = ai_tool('list_test_data', 'ดูสำนวนทดสอบทั้งหมดที่มีในระบบ (เลข -TEST) และเลขทดสอบNext');
        $tools[] = ai_tool('delete_all_test_data', 'ลบสำนวนทดสอบทั้งหมด (เลข -TEST) พร้อมไฟล์ เหตุการณ์ การแจ้งเตือน และเลขรับกลุ่มของsubjectทดสอบ — ไม่แตะข้อมูลจริง ระบบจะถามยืนยันจากผู้ใช้ก่อนลบ');
    }
    $pages = array_values(array_filter(array_map(fn($p) => is_array($p) ? (string)($p['v'] ?? '') : '', (array)($ctx['pages'] ?? []))));
    if ($pages) {
        $labels = implode(', ', array_map(fn($p) => ($p['v'] ?? '') . '=' . ($p['l'] ?? ''), array_filter((array)$ctx['pages'], 'is_array')));
        $tools[] = ai_tool('open_page', 'เปิดเมนู/หน้าของระบบที่ผู้ใช้มีสิทธิ์ (' . mb_substr($labels, 0, 800) . ')',
            ['page' => $s('รหัสหน้า', ['enum' => array_slice($pages, 0, 40)])], ['page']);
    }
    if (!empty($ctx['form']['fields'])) {
        $props = [];
        foreach (array_slice((array)$ctx['form']['fields'], 0, 30) as $f) {
            if (!is_array($f) || empty($f['key'])) continue;
            $d = ['type' => 'string', 'description' => mb_substr((string)($f['label'] ?? $f['key']), 0, 120)];
            $opts = array_values(array_filter(array_map(fn($o) => is_array($o) ? (string)($o['value'] ?? '') : (string)$o, (array)($f['options'] ?? [])), fn($v) => $v !== ''));
            if (!empty($f['multi'])) {
                $d = ['type' => 'array', 'items' => ['type' => 'string'] + ($opts && count($opts) <= 80 ? ['enum' => $opts] : []), 'description' => $d['description'] . ' (เลือกได้หลายค่า)'];
            } elseif ($opts && count($opts) <= 80) $d['enum'] = $opts;
            $props[preg_replace('/[^A-Za-z0-9_]/', '', (string)$f['key'])] = $d;
        }
        if ($props) $tools[] = ai_tool('fill_form', 'กรอกค่าลงในแบบฟอร์ม "' . mb_substr((string)($ctx['form']['title'] ?? ''), 0, 80) . '" ที่ผู้ใช้เปิดอยู่ (ผู้ใช้ตรวจและกดบันทึกเอง) — ส่งเฉพาะช่องที่ต้องการกรอก',
            ['values' => ['type' => 'object', 'properties' => (object)$props, 'description' => 'ค่าที่จะกรอก {ชื่อช่อง: ค่า}']], ['values']);
    }
    return $tools;
}

/* ================================================================
   อ่านไฟล์แนบชั่วคราว (uploads/tmp) ให้ AI วิเคราะห์
   คืน ['text' => ข้อความที่ดึงได้, 'images' => [content part image_url], 'names' => [...]]
   ================================================================ */
function ai_xml_text(string $xml): string {
    $xml = preg_replace('#</w:p>|</a:p>|<w:br/>|</row>#', "\n", $xml);
    $xml = preg_replace('#<w:tab/>|</c>#', "\t", $xml);
    return trim(html_entity_decode(strip_tags($xml), ENT_QUOTES | ENT_XML1, 'UTF-8'));
}
function ai_pdf_text(string $raw): string {
    // ดึงข้อความแบบง่ายจาก content stream (ใช้ได้กับ PDF ที่มีชั้นข้อความ — PDF สแกนจะไม่ได้ข้อความ)
    $out = [];
    if (preg_match_all('#stream\r?\n(.*?)\r?\nendstream#s', $raw, $m)) {
        foreach ($m[1] as $st) {
            $d = @gzuncompress($st); if ($d === false) $d = @gzinflate(substr($st, 2)); if ($d === false) $d = $st;
            if (!preg_match_all('#\((.*?)(?<!\\\\)\)\s*Tj|\[(.*?)\]\s*TJ#s', $d, $tm, PREG_SET_ORDER)) continue;
            foreach ($tm as $t) {
                $seg = $t[1] !== '' ? $t[1] : implode('', preg_match_all('#\((.*?)(?<!\\\\)\)#s', $t[2] ?? '', $mm) ? $mm[1] : []);
                $seg = stripcslashes($seg);
                if (preg_match('//u', $seg) && trim($seg) !== '') $out[] = $seg;
            }
        }
    }
    return trim(implode(' ', $out));
}
/**
 * $opts: ['vision' => โมเดลแชตอ่านรูปได้หรือไม่, 'ocr' => ผลจาก ai_find_ocr() หรือ null]
 * รูปภาพ/PDF สแกน: มีโมเดล OCR → ถอดเป็นข้อความก่อน · ไม่มี/OCR ล้มเหลว → ส่งรูปให้โมเดลแชตถ้าอ่านรูปได้
 */
function ai_read_attachments(array $files, array $prov, array $opts = []): array {
    $dir = realpath(__DIR__ . '/../uploads/tmp');
    $text = []; $images = []; $names = []; $notes = [];
    $vision = $opts['vision'] ?? true;
    $ocr    = $opts['ocr'] ?? null;
    $ocrUsed = 0;
    // ลองถอดข้อความด้วยโมเดล OCR → ข้อความ หรือ null
    $tryOcr = function (string $dataUrl, string $name) use ($ocr, &$notes, &$ocrUsed): ?string {
        if (!$ocr) return null;
        $r = ai_ocr_call($ocr, $dataUrl);
        if ($r['ok']) { $ocrUsed++; return mb_substr($r['text'], 0, 12000); }
        $notes[] = "OCR ไฟล์ {$name} ไม่สำเร็จ: " . mb_substr($r['error'], 0, 150);
        return null;
    };
    $budget = 6 * 1048576; // รวมรูป/PDF ที่ส่งไม่เกิน ~6MB
    foreach (array_slice($files, 0, 8) as $f) {
        $tmp  = is_array($f) ? (string)($f['tmp'] ?? '') : (string)$f;
        $name = is_array($f) ? mb_substr((string)($f['name'] ?? $tmp), 0, 120) : $tmp;
        if (!$dir || !preg_match('/^[a-f0-9]{32}\.([a-z0-9]{2,5})$/', $tmp, $m)) continue; // เฉพาะไฟล์ใน uploads/tmp
        $path = $dir . DIRECTORY_SEPARATOR . $tmp;
        if (!is_file($path)) continue;
        $ext = $m[1]; $size = filesize($path); $names[] = $name;
        $mimes = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp', 'bmp' => 'image/bmp'];
        if (isset($mimes[$ext])) {
            if ($size > $budget) { $text[] = "[ไฟล์ {$name}: รูปใหญ่เกินกว่าจะส่งให้ AI]"; continue; }
            $dataUrl = 'data:' . $mimes[$ext] . ';base64,' . base64_encode(file_get_contents($path));
            $t = $tryOcr($dataUrl, $name);
            if ($t !== null) { $text[] = "[ไฟล์ {$name}: รูปภาพ — ข้อความที่ถอดด้วย OCR]\n" . $t; continue; }
            if (!$vision) {
                $text[] = "[ไฟล์ {$name}: รูปภาพ — โมเดลที่เลือกอ่านรูปไม่ได้]";
                $notes[] = "โมเดลที่เลือกอ่านรูปภาพไม่ได้" . ($ocr ? '' : ' และยังไม่มีโมเดล OCR ที่เปิดใช้งาน') . " — ไฟล์ {$name} จึงไม่ได้ถูกอ่าน";
                continue;
            }
            $budget -= $size;
            $images[] = ['type' => 'image_url', 'image_url' => ['url' => $dataUrl]];
            $text[] = "[ไฟล์ {$name}: รูปภาพ — แนบมาให้อ่านด้วย]";
        } elseif ($ext === 'docx' || $ext === 'xlsx') {
            $z = new ZipArchive(); $t = '';
            if ($z->open($path) === true) {
                $t = $ext === 'docx' ? ai_xml_text((string)$z->getFromName('word/document.xml'))
                                     : ai_xml_text((string)$z->getFromName('xl/sharedStrings.xml'));
                $z->close();
            }
            $text[] = "[ไฟล์ {$name}]\n" . ($t !== '' ? mb_substr($t, 0, 12000) : '(อ่านข้อความไม่ได้)');
        } elseif ($ext === 'pdf') {
            $t = ai_pdf_text((string)file_get_contents($path));
            if (mb_strlen($t) >= 40) {
                $text[] = "[ไฟล์ {$name}]\n" . mb_substr($t, 0, 12000);
            } elseif ($size <= $budget && (($ocr && ($ocr['prov']['type'] ?? '') === 'gemini') || (($prov['type'] ?? '') === 'gemini' && $vision))) {
                // PDF สแกน/ไม่มีชั้นข้อความ — Gemini อ่าน PDF ได้โดยตรง (ผ่าน OCR ก่อนถ้ามี)
                $dataUrl = 'data:application/pdf;base64,' . base64_encode(file_get_contents($path));
                $t = ($ocr && ($ocr['prov']['type'] ?? '') === 'gemini') ? $tryOcr($dataUrl, $name) : null;
                if ($t !== null) { $text[] = "[ไฟล์ {$name}: PDF สแกน — ข้อความที่ถอดด้วย OCR]\n" . $t; continue; }
                if (($prov['type'] ?? '') !== 'gemini' || !$vision) { $text[] = "[ไฟล์ {$name}: PDF ไม่มีชั้นข้อความ — อ่านไม่ได้]"; continue; }
                $budget -= $size;
                $images[] = ['type' => 'image_url', 'image_url' => ['url' => $dataUrl]];
                $text[] = "[ไฟล์ {$name}: PDF — แนบมาให้อ่านด้วย]";
            } else {
                $text[] = "[ไฟล์ {$name}: PDF ไม่มีชั้นข้อความ (อาจเป็นภาพสแกน) — แนะนำแนบเป็นรูปภาพแทน]";
            }
        } else {
            $text[] = "[ไฟล์ {$name}: ประเภท {$ext} อ่านเนื้อหาไม่ได้]";
        }
    }
    if ($ocrUsed) $notes[] = "ถอดข้อความจากรูป/เอกสารสแกน {$ocrUsed} ไฟล์ด้วยโมเดล OCR ({$ocr['model']})";
    return ['text' => implode("\n\n", $text), 'images' => $images, 'names' => $names, 'notes' => $notes];
}
