<?php
/* ============================================================
   api/ai_chat.php — ผู้ช่วย AI (ทุกบทบาทที่ล็อกอินแล้ว)
   GET                  ผู้ให้บริการที่เปิดใช้งาน + โมเดลที่อนุญาต (ไม่มี api_key)
   POST {mode:'chat'}   ส่งบทสนทนาไปยัง LLM (proxy ฝั่งเซิร์ฟเวอร์) → คำตอบ หรือ tool_calls
                        tool_calls ถูกรันในเบราว์เซอร์ผ่าน API เดิมของระบบ (require_auth + สิทธิ์ตามบทบาท)
                        แล้วส่งผลกลับมาเป็นข้อความ role=tool ในรอบNext
   POST {mode:'form'}   ช่วยกรอกแบบฟอร์ม → {values:{…}, advice:"…"} (ผู้ใช้ตรวจก่อนนำไปใช้)
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_ai.php';

$auth   = require_auth();
$uid    = (int)$auth['id'];
$role   = (string)$auth['role'];
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();

if ($method === 'GET') {
    session_write_close();
    try {
        $rows = $db->query('SELECT * FROM ai_providers WHERE active = 1 ORDER BY sort_order, id')->fetchAll();
    } catch (Throwable) { $rows = []; }
    $list = [];
    $hasOcr = false;
    foreach ($rows as $r) {
        $p = ai_provider_public($r);
        // โมเดล OCR ไม่แสดงให้เลือกสนทนา — ระบบใช้อ่านไฟล์แนบเบื้องหลัง
        $caps = (array)$p['model_caps'];
        $p['ocr_models'] = array_values(array_filter($p['enabled_models'], fn($m) => ($caps[$m] ?? '') === 'ocr'));
        if ($p['ocr_models']) $hasOcr = true;
        $p['enabled_models'] = array_values(array_filter($p['enabled_models'], fn($m) => ($caps[$m] ?? '') !== 'ocr'));
        if (!$p['enabled_models']) continue;
        if (!$p['default_model'] || !in_array($p['default_model'], $p['enabled_models'], true)) $p['default_model'] = $p['enabled_models'][0];
        $list[] = $p;
    }
    json_out(['providers' => $list, 'has_ocr' => $hasOcr]);
}

if ($method !== 'POST') err('Method not allowed', 405);

/* ---------- จำกัดความถี่: 20 ครั้ง/นาที/ผู้ใช้ ---------- */
$now = time();
$hits = array_values(array_filter((array)($_SESSION['ai_hits'] ?? []), fn($t) => $t > $now - 60));
if (count($hits) >= 20) { session_write_close(); err('ใช้งานผู้ช่วย AI ถี่เกินไป — กรุณารอสักครู่', 429); }
$hits[] = $now;
$_SESSION['ai_hits'] = $hits;
session_write_close(); // ปล่อย session lock ระหว่างรอ LLM (ไม่บล็อกคำขออื่นของผู้ใช้)

$body = json_decode(file_get_contents('php://input'), true) ?: [];
$mode = ($body['mode'] ?? 'chat') === 'form' ? 'form' : 'chat';

/* ---------- ผู้ให้บริการ + โมเดล ---------- */
$s = $db->prepare('SELECT * FROM ai_providers WHERE id = ? AND active = 1');
$s->execute([(int)($body['provider_id'] ?? 0)]);
$prov = $s->fetch();
if (!$prov) err('ไม่พบการเชื่อมto  AI ที่เปิดใช้งาน — กรุณาเลือกใหม่');
$enabled = json_decode((string)$prov['enabled_models'], true) ?: [];
$model = trim((string)($body['model'] ?? ''));
if ($model === '' || !in_array($model, $enabled, true)) err('โมเดลนี้ไม่ได้รับอนุญาตให้ใช้งาน');
$apiKey = ai_decrypt($prov['api_key']);
$cap = ai_model_cap($prov, $model);
if ($cap === 'ocr') err('โมเดล ' . $model . ' เป็นโมเดล OCR (ถอดข้อความจากรูป) ใช้สนทนาไม่ได้ — กรุณาเลือกโมเดลอื่น');

/* ---------- ข้อมูลผู้ใช้สำหรับ system prompt ---------- */
$u = $db->prepare('SELECT display_name, job_title, group_name FROM users WHERE id = ?');
$u->execute([$uid]);
$me = $u->fetch() ?: ['display_name' => '', 'job_title' => '', 'group_name' => ''];
$roleLabel = $role;
try {
    $rl = $db->prepare('SELECT label FROM role_labels WHERE role = ?');
    $rl->execute([$role]);
    $roleLabel = $rl->fetchColumn() ?: $role;
} catch (Throwable) {}
$thMonths = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
$today = (int)date('j') . ' ' . $thMonths[(int)date('n')] . ' ' . ((int)date('Y') + 543) . ' (' . date('Y-m-d') . ')';
$who = "ผู้ใช้ปัจจุบัน: {$me['display_name']}" . ($me['job_title'] ? " ตำแหน่ง {$me['job_title']}" : '')
     . " · บทบาทในระบบ: {$roleLabel} ({$role})" . ($me['group_name'] ? " · กลุ่ม: {$me['group_name']}" : '') . "\nวันนี้: {$today}";

$clip = fn($v, $n) => mb_substr(is_string($v) ? $v : json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 0, $n);

/* ================================================================
   โหมดช่วยกรอกแบบฟอร์ม
   ================================================================ */
if ($mode === 'form') {
    $form = (array)($body['form'] ?? []);
    $fields = [];
    foreach (array_slice((array)($form['fields'] ?? []), 0, 40) as $f) {
        if (!is_array($f) || empty($f['key'])) continue;
        $line = '- ' . preg_replace('/[^A-Za-z0-9_]/', '', (string)$f['key']) . ': ' . $clip($f['label'] ?? '', 120);
        if (!empty($f['hint'])) $line .= ' — ' . $clip($f['hint'], 200);
        $opts = array_map(fn($o) => is_array($o) ? (($o['value'] ?? '') . (isset($o['label']) && $o['label'] !== ($o['value'] ?? '') ? ' (' . $o['label'] . ')' : '')) : (string)$o, (array)($f['options'] ?? []));
        if ($opts) $line .= "\n  ตัวเลือก (ต้องตอบเป็นค่าก่อนวงเล็บเท่านั้น" . (!empty($f['multi']) ? ' — เลือกได้หลายค่า ตอบเป็น array' : '') . "): " . $clip(implode(' | ', $opts), 3000);
        $fields[] = $line;
    }
    if (!$fields) err('ไม่พบช่องข้อมูลของแบบฟอร์ม');
    $sys = "คุณคือผู้ช่วยกรอกแบบฟอร์มของLegal Affairs Management System Office of the Vocational Education Commission (Vocational Education Commission)\n{$who}\n\n"
         . "งาน: อ่านข้อมูลที่ผู้ใช้ให้ (ข้อความจากเอกสาร/คำบอกเล่า) และบริบท แล้วเสนอค่าสำหรับช่องในแบบฟอร์ม \"" . $clip($form['title'] ?? '', 100) . "\"\n"
         . "ช่องข้อมูล:\n" . implode("\n", $fields) . "\n\n"
         . "กติกา:\n"
         . "1. ตอบเป็น JSON object เท่านั้น รูปแบบ {\"values\": {ชื่อช่อง: ค่า}, \"advice\": \"ข้อเสนอแนะ\"}\n"
         . "2. ใส่เฉพาะช่องที่มีข้อมูลรองรับ ห้ามแต่งข้อมูลที่ไม่มีในต้นฉบับ (ชื่อคน เลขหนังสือ เบอร์โทร ที่อยู่) — ถ้าไม่แน่ใจให้เว้นไว้\n"
         . "3. ช่องที่มีตัวเลือก ต้องตอบเป็นค่าในรายการตัวเลือกเท่านั้น\n"
         . "4. advice: สรุปเหตุผลประกอบการตัดสินใจ ข้อควรระวัง หรือสิ่งที่ผู้ใช้ควรตรวจสอบเพิ่ม เป็นภาษาไทยกระชับ (ไม่เกิน 6 บรรทัด) — เป็นข้อเสนอแนะเท่านั้น ผู้ใช้เป็นผู้ตัดสินใจ\n"
         . "5. ใช้ภาษาราชการไทยที่ถูกต้อง";
    $user = "ค่าปัจจุบันในแบบฟอร์ม:\n" . $clip((object)($body['values'] ?? []), 4000)
          . (!empty($body['context']) ? "\n\nบริบทเพิ่มเติม:\n" . $clip($body['context'], 12000) : '')
          . "\n\nข้อความ/คำขอจากผู้ใช้:\n" . ($clip(trim((string)($body['input'] ?? '')), 15000) ?: '(ไม่มี — ให้เสนอจากบริบทและค่าปัจจุบัน)');
    $files = (array)($body['files'] ?? []);
    $att = ai_read_attachments($files, $prov, ['vision' => $cap === 'vision', 'ocr' => $files ? ai_find_ocr($db, $prov) : null]);
    if ($att['text'] !== '') $user .= "\n\nเนื้อหาจากไฟล์แนบ (อ่านแล้ววิเคราะห์ประกอบการเสนอค่า):\n" . $att['text'];
    $userMsg = ['role' => 'user', 'content' => $att['images'] ? array_merge([['type' => 'text', 'text' => $user]], $att['images']) : $user];
    $r = ai_chat_call($prov, $apiKey, $model, [['role' => 'system', 'content' => $sys], $userMsg], [], ['temperature' => 0.2]);
    if (!$r['ok'] && $att['images']) {
        // โมเดลอาจไม่รองรับรูปภาพ — ลองใหม่แบบข้อความล้วน
        $r = ai_chat_call($prov, $apiKey, $model, [['role' => 'system', 'content' => $sys],
            ['role' => 'user', 'content' => $user . "\n\n(หมายเหตุ: โมเดลนี้อ่านรูปภาพ/PDF สแกนไม่ได้ — วิเคราะห์จากข้อความเท่านั้น)"]], [], ['temperature' => 0.2]);
        if ($r['ok']) $att['notes'][] = 'โมเดลที่เลือกไม่รองรับรูปภาพ — วิเคราะห์จากข้อความเท่านั้น (ตั้งค่าความสามารถโมเดลหรือเพิ่มโมเดล OCR ได้ที่ ตั้งค่าระบบ → ผู้ช่วย AI)';
    }
    audit('ai_form_assist', (string)$prov['id'], $clip(($form['id'] ?? '') . ' model=' . $model . ($r['ok'] ? '' : ' fail'), 250));
    if (!$r['ok']) err('เรียก AI ไม่สำเร็จ: ' . $r['error'], 502);
    $j = ai_extract_json($r['message']['content']);
    if (!$j) json_out(['values' => (object)[], 'advice' => $r['message']['content'], 'raw' => true, 'notes' => $att['notes']]);
    $vals = is_array($j['values'] ?? null) ? $j['values'] : array_diff_key($j, ['advice' => 1]);
    $clean = [];
    foreach ($vals as $k => $v) {
        if (is_array($v) && array_is_list($v)) $v = implode('|', array_map(fn($x) => is_scalar($x) ? (string)$x : '', $v)); // ช่องเลือกหลายค่า
        elseif (is_array($v) || is_object($v)) $v = json_encode($v, JSON_UNESCAPED_UNICODE);
        if ($v === null || $v === '') continue;
        $clean[(string)$k] = is_bool($v) ? $v : (string)$v;
    }
    $advice = $j['advice'] ?? '';
    if (is_array($advice)) $advice = implode("\n", array_map('strval', $advice));
    json_out(['values' => (object)$clean, 'advice' => (string)$advice, 'notes' => $att['notes']]);
}

/* ================================================================
   โหมดแชต (มี tool calling)
   ================================================================ */
$ctx = (array)($body['ctx'] ?? []);
if (!is_array($ctx['form'] ?? null)) unset($ctx['form']);
$sys = "คุณคือ \"ผู้ช่วย AI\" ของLegal Affairs Management System Office of the Vocational Education Commission (Vocational Education Commission) — Complaint Submission System/หนังสือราชการ แปลงเป็นสำนวน มอบหมายนิติกร และMonitor SLA\n"
     . "{$who}\n\n"
     . "แนวทาง:\n"
     . "- ตอบเป็นภาษาไทยสุภาพ กระชับ ใช้ markdown ได้ (หัวข้อย่อย, ตัวหนา, รายการ)\n"
     . "- เมื่อต้องใช้ข้อมูลจริงในระบบ ให้เรียกเครื่องมือ ห้ามเดาหรือแต่งรหัสsubject/ชื่อบุคคล/ตัวเลข\n"
     . "- ท่านเข้าถึงข้อมูลจริงในระบบได้ผ่านเครื่องมือและข้อมูลที่แนบมาด้านล่าง — ห้ามตอบว่าไม่มีสิทธิ์/ดึงข้อมูลไม่ได้ ถ้ายังไม่ได้ลองเรียกเครื่องมือ และห้ามแนะนำเมนูที่ไม่มีอยู่จริง\n"
     . "- เครื่องมือทำงานด้วยสิทธิ์ของผู้ใช้คนนี้เท่านั้น ถ้าเครื่องมือตอบว่าไม่มีสิทธิ์หรือไม่พบข้อมูล ให้แจ้งผู้ใช้ตามจริง ห้ามพยายามหลีกเลี่ยงสิทธิ์\n"
     . "- คำแนะนำเป็นการสนับสนุนการตัดสินใจ — ระบุเหตุผล/ข้อกฎหมายหรือระเบียบที่เกี่ยวข้องเท่าที่มั่นใจ และย้ำว่าผู้ใช้เป็นผู้ตัดสินใจ\n"
     . "- Personal Data Protection (PDPA): เปิดเผยข้อมูลผู้ร้องเท่าที่จำเป็นto การปฏิบัติงาน\n"
     . "- การบันทึก/แก้ไขข้อมูลสำคัญ (มอบหมาย สั่งการ Close subject) ให้แนะนำขั้นตอนและเปิดหน้าที่เกี่ยวข้องให้ผู้ใช้ทำเอง";
if ($role === 'admin') {
    $sys .= "\n- ผู้ดูแลระบบสั่งให้สร้างข้อมูลทดสอบได้ด้วย create_test_cases (สำนวนจำลอง เลขลงท้าย -TEST ชื่อมี \"(ทดสอบ)\") และลบทั้งหมดด้วย delete_all_test_data เมื่อทดสอบเสร็จ"
          . " — ใช้ข้อมูลสมมติ ห้ามใช้ชื่อบุคคลจริง และห้ามแก้ไข/ลบสำนวนจริงในนามของการทดสอบ";
}
if (!empty($ctx['current_view'])) $sys .= "\n\nหน้าที่ผู้ใช้เปิดอยู่: " . $clip($ctx['current_view'], 100);
$g = is_array($ctx['grounding'] ?? null) ? $ctx['grounding'] : [];
if (!empty($g['current_case'])) {
    $sys .= "\n\nsubjectที่ผู้ใช้เปิดดูอยู่ตอนนี้ (ข้อมูลจริงจากระบบ — ถ้าผู้ใช้ถามถึง \"subjectนี้\" หรือsubjectที่ชื่อคล้ายกัน ให้ตอบจากข้อมูลนี้ได้ทันที):\n"
          . $clip($g['current_case'], 7000);
}
if (!empty($g['related_cases'])) {
    $sys .= "

subjectในระบบที่ตรงหรือใกล้เคียงกับคำถาม" . (!empty($g['keywords']) ? ' (คำสำคัญ: ' . $clip(implode(', ', (array)$g['keywords']), 200) . ')' : '')
          . " — ค้นจากข้อมูลจริงในระบบแล้ว ใช้ตอบได้ทันที ถ้าไม่พอให้ค้นเพิ่มด้วยเครื่องมือ:
"
          . $clip($g['related_cases'], 5000);
}
if (isset($g['visible_total'])) $sys .= "\nจำนวนsubjectที่ผู้ใช้คนนี้มีสิทธิ์เห็น: " . (int)$g['visible_total'];
if (!empty($ctx['form']['title'])) {
    $sys .= "\nแบบฟอร์มที่เปิดอยู่: " . $clip($ctx['form']['title'], 100) . " — ค่าปัจจุบัน: " . $clip((object)($ctx['form']['values'] ?? []), 3000)
          . "\nถ้าผู้ใช้ขอให้ช่วยกรอก ให้ใช้เครื่องมือ fill_form";
    if (!empty($ctx['form']['context'])) $sys .= "\nบริบทของแบบฟอร์ม: " . $clip($ctx['form']['context'], 6000);
}

$msgs = [['role' => 'system', 'content' => $sys]];
$in = array_slice(array_values(array_filter((array)($body['messages'] ?? []), 'is_array')), -40);
foreach ($in as $m) {
    $r = (string)($m['role'] ?? '');
    if ($r === 'user') {
        $msgs[] = ['role' => 'user', 'content' => $clip((string)($m['content'] ?? ''), 15000)];
    } elseif ($r === 'assistant') {
        $a = ['role' => 'assistant', 'content' => $clip((string)($m['content'] ?? ''), 15000)];
        $calls = [];
        foreach (array_slice((array)($m['tool_calls'] ?? []), 0, 10) as $tc) {
            if (!is_array($tc) || empty($tc['function']['name'])) continue;
            $calls[] = ['id' => $clip((string)($tc['id'] ?? ''), 100), 'type' => 'function', 'function' => [
                'name' => $clip((string)$tc['function']['name'], 64), 'arguments' => $clip((string)($tc['function']['arguments'] ?? '{}'), 4000)]];
        }
        if ($calls) { $a['tool_calls'] = $calls; if ($a['content'] === '') $a['content'] = null; }
        $msgs[] = $a;
    } elseif ($r === 'tool') {
        $msgs[] = ['role' => 'tool', 'tool_call_id' => $clip((string)($m['tool_call_id'] ?? ''), 100), 'content' => $clip((string)($m['content'] ?? ''), 14000)];
    }
}
if (count($msgs) < 2) err('ไม่มีข้อความ');

$tools = ai_tool_defs($role, $ctx);
$r = ai_chat_call($prov, $apiKey, $model, $msgs, $tools);

// ถ้าโมเดลไม่รองรับ tool calling (ถูกตัดออกอัตโนมัติ) แต่บทสนทนามีผลจาก tool อยู่แล้ว → แปลงเป็นข้อความธรรมดาแล้วลองใหม่
if (!$r['ok'] && preg_grep('/./', array_map(fn($m) => $m['role'] === 'tool' ? 'x' : '', $msgs))) {
    $flat = [];
    foreach ($msgs as $m) {
        if ($m['role'] === 'tool') $flat[] = ['role' => 'user', 'content' => "[ผลจากเครื่องมือ]\n" . $m['content']];
        elseif ($m['role'] === 'assistant') $flat[] = ['role' => 'assistant', 'content' => (string)($m['content'] ?? '')];
        else $flat[] = $m;
    }
    $r = ai_chat_call($prov, $apiKey, $model, $flat, []);
}

$callNames = $r['ok'] ? array_map(fn($c) => $c['function']['name'], $r['message']['tool_calls']) : [];
audit('ai_chat', (string)$prov['id'], $clip('model=' . $model . ($callNames ? ' tools=' . implode(',', $callNames) : '') . ($r['ok'] ? '' : ' fail'), 250));
if (!$r['ok']) err('เรียก AI ไม่สำเร็จ: ' . $r['error'], 502);
json_out([
    'message' => ['role' => 'assistant', 'content' => $r['message']['content'], 'tool_calls' => $r['message']['tool_calls']],
    'tools_dropped' => $r['tools_dropped'] ?? false,
]);
