/* ============================================================
   ai-assistant.jsx — ผู้ช่วย AI
   - AiChatWidget      ปุ่มลอย + หน้าต่างแชต (พิมพ์/พูด) พร้อม tool calling
   - AiAssistButton    ปุ่ม "AI ช่วยกรอก" ในแบบฟอร์ม (เสนอค่า + ข้อเสนอแนะประกอบการตัดสินใจ)
   - useAiForm         ลงทะเบียนแบบฟอร์มที่เปิดอยู่ ให้แชตกรอกให้ได้ (fill_form)
   - AiSettingsPage    ตั้งค่าการเชื่อมต่อ LLM (admin)
   ความปลอดภัย: เครื่องมือทุกตัวรันในเบราว์เซอร์ผ่าน api{} เดิม → ผ่าน require_auth และสิทธิ์ตามบทบาทของผู้ใช้
   API key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น (api/ai_chat.php เป็น proxy)
   ============================================================ */

Object.assign(P, {
  sparkle: "M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8zM5 2l.6 1.4L7 4l-1.4.6L5 6l-.6-1.4L3 4l1.4-.6z",
  mic: "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8",
  bot: "M12 8V4M8 4h8M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM9 13v1M15 13v1M2 13h1M21 13h1",
  trash: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
  plug: "M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4",
});

/* ---------------- API ---------------- */
const aiApi = {
  providers:   ()          => apiFetch('/api/ai_chat.php'),
  chat:        (data)      => apiFetch('/api/ai_chat.php', { method:'POST', body: JSON.stringify({ mode:'chat', ...data }) }),
  form:        (data)      => apiFetch('/api/ai_chat.php', { method:'POST', body: JSON.stringify({ mode:'form', ...data }) }),
  adminList:   ()          => apiFetch('/api/ai_providers.php'),
  adminCreate: (data)      => apiFetch('/api/ai_providers.php', { method:'POST', body: JSON.stringify(data) }),
  adminUpdate: (id, data)  => apiFetch('/api/ai_providers.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  adminDelete: (id)        => apiFetch('/api/ai_providers.php?id=' + id, { method:'DELETE' }),
  adminTest:   (id, data)  => apiFetch('/api/ai_providers.php?action=test' + (id ? '&id=' + id : ''), { method:'POST', body: JSON.stringify(data || {}) }),
  adminPing:   (id, model) => apiFetch('/api/ai_providers.php?action=ping&id=' + id, { method:'POST', body: JSON.stringify({ model }) }),
};

/* ---------------- ผู้ให้บริการที่เปิดใช้งาน (แคชร่วม) ---------------- */
const aiProvStore = { list: null, p: null, subs: new Set() };
function aiLoadProviders(force) {
  if (!force && aiProvStore.p) return aiProvStore.p;
  aiProvStore.p = aiApi.providers().then(r => r.providers || []).catch(() => [])
    .then(list => { aiProvStore.list = list; aiProvStore.subs.forEach(f => f(list)); return list; });
  return aiProvStore.p;
}
function useAiProviders() {
  const [list, setList] = useState(aiProvStore.list);
  useEffect(() => {
    aiProvStore.subs.add(setList);
    if (!window.__INITIAL_USER__) setList([]); else aiLoadProviders().then(setList);
    return () => { aiProvStore.subs.delete(setList); };
  }, []);
  return list;
}

/** โมเดลที่ผู้ใช้เลือก (จำไว้ในเบราว์เซอร์) */
function useAiSelection(providers) {
  const read = () => { try { return JSON.parse(localStorage.getItem('cgts_ai_sel') || 'null'); } catch (e) { return null; } };
  const [sel, setSelRaw] = useState(read);
  const setSel = (s) => { setSelRaw(s); try { localStorage.setItem('cgts_ai_sel', JSON.stringify(s)); } catch (e) {} window.dispatchEvent(new Event('cgts-ai-sel')); };
  useEffect(() => { const f = () => setSelRaw(read()); window.addEventListener('cgts-ai-sel', f); return () => window.removeEventListener('cgts-ai-sel', f); }, []);
  const list = providers || [];
  const valid = sel && list.some(p => p.id === sel.provider_id && p.enabled_models.includes(sel.model));
  const eff = valid ? sel : (list[0] ? { provider_id: list[0].id, model: list[0].default_model || list[0].enabled_models[0] } : null);
  return [eff, setSel];
}

function AiModelPicker({ providers, sel, setSel, compact }) {
  const opts = [];
  (providers || []).forEach(p => p.enabled_models.forEach(m => opts.push({ p, m })));
  if (!sel || opts.length === 0) return null;
  const cur = (providers || []).find(p => p.id === sel.provider_id);
  if (opts.length === 1) return <span className="faint tiny" title={cur ? cur.name : ''} style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',maxWidth:220}}>{cur ? cur.name + ' · ' : ''}{sel.model}</span>;
  return (
    <select className="select ai-picker" style={compact ? {} : {maxWidth:'100%'}} value={sel.provider_id + '::' + sel.model} title="เลือกผู้ให้บริการและโมเดล"
      onChange={e => { const [pid, ...rest] = e.target.value.split('::'); setSel({ provider_id: Number(pid), model: rest.join('::') }); }}>
      {(providers || []).map(p => (
        <optgroup key={p.id} label={p.name}>
          {p.enabled_models.map(m => <option key={m} value={p.id + '::' + m}>{m}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/* ---------------- พูดเป็นข้อความ (Web Speech API, th-TH) ---------------- */
function useAiSpeech(onText) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef(null);
  const cbRef = useRef(onText); cbRef.current = onText;
  useEffect(() => () => { try { recRef.current && recRef.current.abort(); } catch (e) {} }, []);
  const start = () => {
    if (!SR) { setError('เบราว์เซอร์นี้ไม่รองรับการพูดเป็นข้อความ (แนะนำ Google Chrome หรือ Microsoft Edge)'); return; }
    setError('');
    const r = new SR();
    r.lang = 'th-TH'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      let fin = '', mid = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t; else mid += t;
      }
      if (fin) cbRef.current(fin.trim());
      setInterim(mid);
    };
    r.onerror = (e) => {
      const m = { 'not-allowed': 'ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน — กรุณาอนุญาตในเบราว์เซอร์', 'service-not-allowed': 'ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน (ต้องเปิดผ่าน https)',
                  'no-speech': 'ไม่ได้ยินเสียง — ลองพูดใหม่อีกครั้ง', 'audio-capture': 'ไม่พบไมโครโฟน', 'network': 'บริการแปลงเสียงเชื่อมต่อไม่ได้' }[e.error];
      if (m) setError(m);
    };
    r.onend = () => { setListening(false); setInterim(''); };
    try { r.start(); recRef.current = r; setListening(true); } catch (e) { setError(e.message); }
  };
  const stop = () => { try { recRef.current && recRef.current.stop(); } catch (e) {} };
  return { supported: !!SR, listening, interim, error, toggle: () => (listening ? stop() : start()), stop };
}

function AiMicButton({ speech, size = 34 }) {
  if (!speech.supported) return null;
  return (
    <button type="button" className={"icon-btn ai-mic" + (speech.listening ? " on" : "")} style={{width:size,height:size,flexShrink:0}}
      onClick={speech.toggle} title={speech.listening ? "หยุดฟัง" : "พูดเป็นข้อความ (ภาษาไทย)"}>
      <Icon name="mic" style={{width:17,height:17}}/>
    </button>
  );
}

/* ---------------- markdown แบบย่อ (escape ก่อนเสมอ) ---------------- */
function aiMarkdown(src) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inl = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>');
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let html = '', list = null, table = null, code = null;
  const flushList = () => { if (list) { html += `</${list}>`; list = null; } };
  const flushTable = () => {
    if (!table) return;
    const rows = table.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r));
    html += '<table class="ai-table">' + rows.map((r, i) => {
      const cells = r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|');
      return '<tr>' + cells.map(c => i === 0 ? `<th>${inl(c.trim())}</th>` : `<td>${inl(c.trim())}</td>`).join('') + '</tr>';
    }).join('') + '</table>';
    table = null;
  };
  for (const line of lines) {
    if (code !== null) { if (/^```/.test(line)) { html += `<pre>${esc(code)}</pre>`; code = null; } else code += line + '\n'; continue; }
    if (/^```/.test(line)) { flushList(); flushTable(); code = ''; continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { flushList(); (table = table || []).push(line); continue; }
    flushTable();
    let m;
    if ((m = line.match(/^\s*#{1,6}\s+(.*)$/))) { flushList(); html += `<div class="ai-h">${inl(m[1])}</div>`; continue; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list !== 'ul') { flushList(); html += '<ul>'; list = 'ul'; } html += `<li>${inl(m[1])}</li>`; continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { flushList(); html += '<ol>'; list = 'ol'; } html += `<li>${inl(m[1])}</li>`; continue; }
    flushList();
    html += line.trim() === '' ? '<div class="ai-gap"></div>' : `<div>${inl(line)}</div>`;
  }
  if (code !== null) html += `<pre>${esc(code)}</pre>`;
  flushList(); flushTable();
  return html;
}

/* ---------------- แบบฟอร์มที่เปิดอยู่ (ให้แชตกรอกได้) ---------------- */
const aiFormStore = { list: [], subs: new Set(),
  add(e) { this.list.push(e); this.emit(); }, remove(e) { this.list = this.list.filter(x => x !== e); this.emit(); },
  active() { return this.list.length ? this.list[this.list.length - 1].get() : null; },
  emit() { this.subs.forEach(f => f(this.list.length)); } };
function useAiForm(spec) {
  const ref = useRef(spec); ref.current = spec;
  useEffect(() => { const e = { get: () => ref.current }; aiFormStore.add(e); return () => aiFormStore.remove(e); }, []);
}

const aiOptVal = o => (o && typeof o === 'object') ? String(o.value) : String(o);
const aiOptLabel = o => (o && typeof o === 'object') ? String(o.label ?? o.value) : String(o);
/** ตรวจค่าที่ AI เสนอกับตัวเลือกของช่อง (รับได้ทั้ง value และ label) → ค่า หรือ undefined */
function aiCoerce(field, v) {
  if (v === undefined || v === null) return undefined;
  if (field.multi) {
    if (typeof v === 'string' && /^\s*\[/.test(v)) { try { v = JSON.parse(v); } catch (e) {} }
    const parts = (Array.isArray(v) ? v : String(v).split(/\s*[|\n]\s*/)).map(x => aiCoerce({ ...field, multi: false }, x)).filter(x => x !== undefined);
    return parts.length ? [...new Set(parts)].join('|') : undefined;
  }
  const s = String(v).trim();
  if (!field.options || !field.options.length) return s === '' ? undefined : s;
  const hit = field.options.find(o => aiOptVal(o) === s) || field.options.find(o => aiOptLabel(o) === s)
           || field.options.find(o => aiOptLabel(o).replace(/\s*\(.*\)\s*$/, '') === s.replace(/\s*\(.*\)\s*$/, ''));
  return hit ? aiOptVal(hit) : undefined;
}
function aiShowVal(field, v) {
  if (v === undefined || v === null || v === '') return '—';
  if (field.multi) return String(v).split('|').map(x => aiShowVal({ ...field, multi: false }, x)).join(', ');
  const o = (field.options || []).find(x => aiOptVal(x) === String(v));
  return o ? aiOptLabel(o) : String(v);
}
function aiFormPayload(spec) {
  return {
    id: spec.id, title: spec.title,
    fields: spec.fields.map(f => ({ key: f.key, label: f.label, hint: f.hint || undefined, multi: f.multi || undefined,
      options: f.options ? f.options.map(o => (o && typeof o === 'object') ? { value: aiOptVal(o), label: aiOptLabel(o) } : String(o)) : undefined })),
  };
}

/* ---------------- เครื่องมือ (รันผ่าน api{} เดิม — สิทธิ์ตามผู้ใช้) ---------------- */
const AI_TOOL_LABEL = {
  search_cases:'ค้นหาเรื่อง', get_case:'อ่านรายละเอียดเรื่อง', get_case_memos:'อ่านข้อความเกษียน', case_statistics:'สรุปสถิติเรื่อง',
  list_officers:'ดูรายชื่อบุคลากร', list_groups:'ดูกลุ่มงาน', list_circulars:'ดูหนังสือเวียน', list_notifications:'ดูการแจ้งเตือน',
  get_sla_steps:'ดูขั้นตอน SLA', list_todos:'ดูรายการที่ต้องทำ', create_todo:'เพิ่มรายการที่ต้องทำ', open_case:'เปิดหน้าเรื่อง',
  open_page:'เปิดหน้า', list_pending_proposals:'ดูข้อเสนอรอพิจารณา', fill_form:'กรอกแบบฟอร์ม',
};
const AI_SLA_TH = { g:'ทันกำหนด', a:'ใกล้ครบกำหนด', r:'เกินกำหนด' };

function aiCompact(v, depth = 0) {
  if (v === null || v === undefined) return v;
  if (typeof v === 'string') return v.length > 1500 ? v.slice(0, 1500) + '…' : v;
  if (Array.isArray(v)) return depth > 3 ? `[${v.length} รายการ]` : v.slice(0, 25).map(x => aiCompact(x, depth + 1));
  if (typeof v === 'object') {
    if (depth > 3) return '{…}';
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (/token|password|hash|stored|^sn$|secret|ip$/i.test(k) || x === null || x === '') continue;
      o[k] = aiCompact(x, depth + 1);
    }
    return o;
  }
  return v;
}

/* ความคล้ายแบบ trigram ตัวอักษร — ภาษาไทยไม่เว้นวรรคและสะกดคลาดเคลื่อนบ่อย (เช่น กระทะ/กะทะ) */
function aiGrams(s) {
  const t = String(s || '').toLowerCase().replace(/[\s"'“”‘’.,!?()\[\]{}:;\-–—/]+/g, '');
  const g = new Set(); for (let i = 0; i + 3 <= t.length; i++) g.add(t.slice(i, i + 3)); return g;
}
function aiFuzzyScore(qGrams, text) {
  if (!qGrams.size) return 0;
  const tg = aiGrams(text); let n = 0; qGrams.forEach(x => { if (tg.has(x)) n++; });
  return n;
}
// เรียงเรื่องตามความคล้ายกับข้อความ (ใช้เมื่อค้นแบบตรงตัวไม่เจอ / เตรียมบริบทให้โมเดลที่เรียกเครื่องมือไม่เก่ง)
function aiFuzzyCases(cases, q, limit = 5, minScore = 3) {
  const qg = aiGrams(q);
  return (cases || []).map(c => ({ c, s: aiFuzzyScore(qg, [c.subject, c.id, c.agency, c.orig_doc_no, c.reg].join(' ')) }))
    .filter(x => x.s >= minScore).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.c);
}

async function aiRunTool(name, a, env) {
  const offName = (offs, id) => { const o = (offs || []).find(x => String(x.id) === String(id)); return o ? o.name : (id || null); };
  const getCases = async () => { if (!env.cache.cases) { env.cache.cases = await api.getCases(); aiRememberCases(env.cache.cases); } return env.cache.cases; };
  const getOffs = async () => (env.cache.offs = env.cache.offs || await api.getOfficers().catch(() => []));
  const brief = (c, offs) => ({ id: c.id, subject: c.subject, status: (STATUS[c.status] || {}).label || c.status, priority: c.priority,
    group: c.assigned_group || c.cat || undefined, agency: c.agency || undefined, received: c.received, due: c.due || undefined,
    sla: AI_SLA_TH[c.sla] || undefined, assignee: c.assignee ? offName(offs, c.assignee) : 'ยังไม่มอบหมาย', orig_doc_no: c.orig_doc_no || undefined });
  switch (name) {
    case 'search_cases': {
      const [cs, offs] = await Promise.all([getCases(), getOffs()]);
      const kw = String(a.query || '').trim().toLowerCase();
      let rows = cs.filter(c => (!a.status || c.status === a.status) && (!a.overdue_only || c.sla === 'r') &&
        (!kw || [c.id, c.subject, c.agency, c.orig_doc_no, c.reg, c.cat, c.assigned_group, c.channel].some(x => String(x || '').toLowerCase().includes(kw))));
      const lim = Math.min(Math.max(parseInt(a.limit) || 15, 1), 40);
      if (kw && !rows.length) {   // ไม่พบแบบตรงตัว → ค้นแบบคล้าย (สะกดต่าง/ไม่เว้นวรรค)
        const fz = aiFuzzyCases(cs.filter(c => (!a.status || c.status === a.status) && (!a.overdue_only || c.sla === 'r')), kw, lim);
        if (fz.length) return { total_visible: cs.length, matched: fz.length, note: 'ไม่พบคำค้นแบบตรงตัว — แสดงเรื่องที่ชื่อใกล้เคียง', cases: fz.map(c => brief(c, offs)) };
      }
      return { total_visible: cs.length, matched: rows.length, cases: rows.slice(0, lim).map(c => brief(c, offs)) };
    }
    case 'get_case': {
      const c = await api.getCase(String(a.case_id || ''));
      const offs = await getOffs();
      const out = aiCompact(c);
      if (c.assignee || c.assignee_id) out.assignee_name = offName(offs, c.assignee || c.assignee_id);
      if (c.files) out.files = c.files.map(f => f.n);
      return out;
    }
    case 'get_case_memos': return aiCompact(await api.getCaseMemos(String(a.case_id || '')));
    case 'case_statistics': {
      const cs = await getCases();
      const by = (f) => cs.reduce((m, c) => { const k = f(c) || 'ไม่ระบุ'; m[k] = (m[k] || 0) + 1; return m; }, {});
      return { total: cs.length, by_status: by(c => (STATUS[c.status] || {}).label || c.status), by_group: by(c => c.assigned_group || c.cat),
               by_priority: by(c => c.priority), by_sla: by(c => AI_SLA_TH[c.sla]), unassigned: cs.filter(c => !c.assignee).length };
    }
    case 'list_officers': {
      const offs = await getOffs();
      return offs.filter(o => (o.active === undefined || Number(o.active) === 1) && (!a.group || (o.group || '') === a.group))
        .map(o => ({ id: o.id, name: o.name, group: o.group || undefined, duty: o.duty || o.role || undefined, load: o.load ?? undefined }));
    }
    case 'list_groups': return (await api.getGroups()).map(g => ({ id: g.id, name: g.name, leader: g.leader_name || undefined }));
    case 'list_circulars': {
      const r = await api.getCirculars(); const kw = String(a.query || '').toLowerCase();
      return (r.items || []).filter(c => !kw || [c.subject, c.agency, c.channel, c.orig_doc_no].some(x => String(x || '').toLowerCase().includes(kw)))
        .slice(0, 25).map(c => ({ id: c.id, subject: c.subject, agency: c.agency, priority: c.priority, created_at: c.created_at, read: !!c.my_read_at }));
    }
    case 'list_notifications': {
      const r = await api.getNotifications(30); const items = Array.isArray(r) ? r : (r.items || r.notifications || []);
      return aiCompact(items.filter(n => !a.unread_only || !Number(n.is_read || n.read || 0)).slice(0, 20));
    }
    case 'get_sla_steps': return (await api.getSlaSteps()).map(s => ({ step_key: s.step_key, label: s.label, days: s.days_allowed, track: s.track }));
    case 'list_todos': return (await api.listTodos()).map(t => ({ id: t.id, title: t.title, detail: t.detail, done: !!Number(t.done) }));
    case 'create_todo': {
      const title = String(a.title || '').trim();
      if (!title) return { error: 'ต้องระบุชื่องาน' };
      const ok = await env.confirm(`เพิ่มรายการที่ต้องทำ: "${title}"${a.detail ? '\n' + a.detail : ''}`);
      if (!ok) return { cancelled: true, message: 'ผู้ใช้ยกเลิก' };
      const t = await api.createTodo({ title, detail: a.detail || '' });
      return { ok: true, id: t.id };
    }
    case 'open_case': { await api.getCase(String(a.case_id || '')); env.openCase(String(a.case_id)); return { ok: true }; }
    case 'open_page': {
      if (!(env.pages || []).some(p => p.v === a.page)) return { error: 'ไม่มีหน้านี้ หรือไม่มีสิทธิ์เข้าถึง' };
      env.navigate(a.page); return { ok: true };
    }
    case 'list_pending_proposals': return aiCompact(await api.getAssignProposals());
    case 'list_test_data': {
      const r = await api.getTestCases();
      return { count: r.count, next_id: r.next_id, group_receipts: r.group_receipts,
        cases: (r.cases || []).slice(0, 50).map(c => ({ id: c.id, subject: c.subject, status: (STATUS[c.status] || {}).label || c.status })) };
    }
    case 'create_test_cases': {
      const list = (Array.isArray(a.cases) ? a.cases : []).filter(c => c && String(c.subject || '').trim()).slice(0, 20);
      if (!list.length) return { error: 'ต้องระบุรายการสำนวนอย่างน้อย 1 เรื่อง' };
      const tag = s => String(s).includes('(ทดสอบ)') ? String(s).trim() : '(ทดสอบ) ' + String(s).trim();
      const ok = await env.confirm(`สร้างสำนวนทดสอบ ${list.length} เรื่อง (เลขลงท้าย -TEST)\n` + list.map(c => '• ' + tag(c.subject)).join('\n'));
      if (!ok) return { cancelled: true, message: 'ผู้ใช้ยกเลิก' };
      const created = [], failed = [];
      for (const c of list) {
        const track = ['discipline', 'legal', 'general'].includes(c.track) ? c.track : 'discipline';
        try {
          const r = await api.createCase({ is_test: true, subject: tag(c.subject), track,
            cat: c.cat || (TRACKS[track]?.cats || [])[0] || '', priority: c.priority || 'ปกติ',
            agency: c.agency || '', detail: c.detail || '', channel: 'หนังสือราชการ' });
          const id = r.id || r.case_id || (r.case && r.case.id);
          if (id && c.status && c.status !== 'received') await api.updateCase(id, { status: c.status }).catch(() => {});
          created.push(id || '(ไม่ทราบเลข)');
        } catch (e) { failed.push({ subject: c.subject, error: e.message }); }
      }
      env.cache.cases = null; env.dataChanged && env.dataChanged();
      return { created, failed, note: 'สำนวนทดสอบมีเลขลงท้าย -TEST — ลบทั้งหมดได้ด้วย delete_all_test_data' };
    }
    case 'delete_all_test_data': {
      const info = await api.getTestCases();
      if (!info.count && !info.group_receipts) return { ok: true, deleted: 0, message: 'ไม่มีข้อมูลทดสอบในระบบ' };
      const ok = await env.confirm(`ลบสำนวนทดสอบทั้งหมด ${info.count} เรื่อง (เลข -TEST) พร้อมไฟล์ ไทม์ไลน์ การแจ้งเตือน และเลขรับกลุ่มของเรื่องทดสอบ\nข้อมูลจริงจะไม่ถูกแตะต้อง — ลบแล้วกู้คืนไม่ได้`);
      if (!ok) return { cancelled: true, message: 'ผู้ใช้ยกเลิก' };
      const r = await api.purgeTestData();
      env.cache.cases = null; env.dataChanged && env.dataChanged();
      return { deleted: (r.deleted || []).length, failed: r.failed || [], group_receipts_deleted: r.group_receipts_deleted };
    }
    case 'fill_form': {
      const spec = aiFormStore.active();
      if (!spec) return { error: 'ไม่มีแบบฟอร์มที่เปิดอยู่' };
      const vals = (a && typeof a.values === 'object' && a.values) || a || {};
      const patch = {}, skipped = [];
      for (const [k, v] of Object.entries(vals)) {
        const f = spec.fields.find(x => x.key === k);
        if (!f) { skipped.push(k); continue; }
        const cv = aiCoerce(f, v);
        if (cv === undefined) skipped.push(k); else patch[k] = cv;
      }
      if (Object.keys(patch).length) spec.apply(patch);
      return { filled: Object.keys(patch), skipped, note: 'กรอกแล้ว — ผู้ใช้จะตรวจสอบและกดบันทึกเอง' };
    }
    default: return { error: 'ไม่รู้จักเครื่องมือ ' + name };
  }
}

/* ================================================================
   หน้าต่างแชต (ปุ่มลอย)
   ================================================================ */
/* รหัสเรื่องที่ผู้ใช้มีสิทธิ์เห็น (id → หัวข้อ) — ใช้ทำปุ่ม "เปิดเรื่อง" ใต้คำตอบ เฉพาะรหัสที่มีอยู่จริง */
const aiKnownCases = new Map();
function aiRememberCases(cs) { (cs || []).forEach(c => c && c.id && aiKnownCases.set(String(c.id), c.subject || '')); }
function aiCaseRefs(text) {
  const found = [];
  String(text || '').replace(/[A-Za-z][A-Za-z0-9]{1,9}-\d{2,4}-\d{2,6}/g, m => { if (aiKnownCases.has(m) && !found.includes(m)) found.push(m); return m; });
  return found.slice(0, 6);
}

/* ข้อมูลอ้างอิงที่แนบไปกับคำถาม (ดึงผ่าน API ตามสิทธิ์ผู้ใช้) — ให้โมเดลที่ไม่รองรับ/ไม่ค่อยเรียกเครื่องมือยังตอบจากข้อมูลจริงได้ */
/** คำสำคัญจากคำถาม — ตัดคำสั่ง/คำเชื่อมที่ไม่ใช่เนื้อหา เช่น "ค้นหาสำนวนเรื่องชู้สาวให้หน่อย" → ["ชู้สาว"] */
const AI_STOPWORDS = ['ช่วยค้นหา','ช่วยหา','ค้นหา','ขอดู','แสดง','รายการ','สำนวน','เรื่องที่','เรื่อง','หนังสือ','ทั้งหมด','ให้หน่อย','หน่อย','เกี่ยวกับ','เกี่ยวข้องกับ','เกี่ยวข้อง','อะไรบ้าง','บ้าง','ครับ','ค่ะ','ด้วย','ตอนนี้','ในระบบ','please'];
function aiKeywords(q) {
  let s = ' ' + String(q || '').toLowerCase().replace(/[?!,.:;"'()\[\]{}]/g, ' ') + ' ';
  for (const w of [...AI_STOPWORDS].sort((a, b) => b.length - a.length)) s = s.split(w).join(' ');
  return [...new Set(s.split(/\s+/).filter(w => w.length >= 2))].slice(0, 6);
}

async function aiGrounding(q, currentCaseId) {
  const out = {};
  const [cs, offs] = await Promise.all([api.getCases().catch(() => []), api.getOfficers().catch(() => [])]);
  const offName = id => { const o = (offs || []).find(x => String(x.id) === String(id)); return o ? o.name : (id || undefined); };
  const brief = c => ({ id: c.id, subject: c.subject, status: (STATUS[c.status] || {}).label || c.status, group: c.assigned_group || undefined,
    co_groups: (c.co_groups || []).length ? c.co_groups : undefined, received: c.received, due: c.due || undefined,
    sla: AI_SLA_TH[c.sla] || undefined, assignee: c.assignee ? offName(c.assignee) : 'ยังไม่มอบหมาย',
    lawyer: c.lawyer ? offName(c.lawyer) : undefined, channel: c.channel || undefined });
  if (currentCaseId) {
    try {
      const c = await api.getCase(currentCaseId);
      const cur = brief({ ...c, assignee: c.assignee || c.assignee_id, received: c.received || c.received_date, due: c.due || c.due_date });
      cur.priority = c.priority; cur.agency = c.agency || undefined; cur.group_recv_no = c.group_recv_no || undefined;
      cur.lawyer_sent = !!c.lawyer_sent_at;
      if (c.detail) cur.detail = String(c.detail).slice(0, 1200);
      cur.steps = (c.steps || []).map(s => `${s.label || s.step_key}: ${s.ev_status === 'done' ? 'เสร็จแล้ว' : s.ev_status === 'active' ? 'กำลังดำเนินการ' : 'ยังไม่เริ่ม'}`);
      try {
        const memos = await api.getCaseMemos(currentCaseId);
        const list = Array.isArray(memos) ? memos : (memos.items || memos.memos || []);
        cur.memos = list.slice(-8).map(m => aiCompact({ step: m.kind, by: m.actor_name, at: m.when, text: String(m.text || '').slice(0, 400), recv_no: m.extra || undefined }));
      } catch (e) {}
      out.current_case = cur;
    } catch (e) {}
  }
  /* ค้นแบบคำสำคัญ (ตัดคำสั่ง/คำฟุ่มเฟือยออก) ในหัวข้อ รายละเอียด หน่วยงาน หมวด — แล้วเสริมด้วยการค้นแบบคล้าย
     ทำให้โมเดลที่ไม่เรียกเครื่องมือก็ยังได้ข้อมูลจริงไปตอบ */
  const others = cs.filter(c => c.id !== currentCaseId);
  const kws = aiKeywords(q);
  const hay = c => [c.id, c.subject, c.detail, c.agency, c.cat, c.assigned_group, c.orig_doc_no, c.reg].join(' ').toLowerCase();
  const kwHits = kws.length ? others.filter(c => kws.some(k => hay(c).includes(k))) : [];
  const seen = new Set(kwHits.map(c => c.id));
  const rel = [...kwHits.slice(0, 10), ...aiFuzzyCases(others, q, 5).filter(c => !seen.has(c.id))].slice(0, 12).map(brief);
  if (rel.length) out.related_cases = rel;
  if (kws.length) out.keywords = kws;
  out.visible_total = cs.length;
  aiRememberCases(cs);
  return out;
}

function AiChatWidget({ user, pages, currentView, currentCaseId, onNavigate, onOpenCase, onDataChanged }) {
  const providers = useAiProviders();
  const [sel, setSel] = useAiSelection(providers);
  const storeKey = 'cgts_ai_chat_' + (user && user.id);
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(() => { try { return JSON.parse(sessionStorage.getItem(storeKey) || '[]'); } catch (e) { return []; } });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [confirmReq, setConfirmReq] = useState(null);
  const [formCount, setFormCount] = useState(aiFormStore.list.length);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const speech = useAiSpeech(t => setText(s => (s ? s.trimEnd() + ' ' : '') + t));

  useEffect(() => { aiFormStore.subs.add(setFormCount); return () => aiFormStore.subs.delete(setFormCount); }, []);
  useEffect(() => { try { sessionStorage.setItem(storeKey, JSON.stringify(msgs.slice(-60))); } catch (e) {} }, [msgs]);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; }, [msgs, busy, status, open, confirmReq]);
  useEffect(() => { if (open && inputRef.current) inputRef.current.focus(); }, [open]);
  // บทสนทนาเดิม (sessionStorage) → โหลดรายชื่อเรื่องเพื่อให้ปุ่มเปิดเรื่องแสดงได้
  const [, setKnownTick] = useState(0);
  useEffect(() => { if (open && !aiKnownCases.size) api.getCases().then(cs => { aiRememberCases(cs); setKnownTick(t => t + 1); }).catch(() => {}); }, [open]);
  useEffect(() => { const f = () => setOpen(true); window.addEventListener('cgts-ai-open', f); return () => window.removeEventListener('cgts-ai-open', f); }, []);

  if (!providers || providers.length === 0) return null;
  const activeForm = formCount ? aiFormStore.active() : null;

  const send = async (raw) => {
    const q = String(raw ?? text).trim();
    if (!q || busy || !sel) return;
    speech.stop();
    setText(''); setErr(''); setBusy(true);
    let convo = [...msgs, { role: 'user', content: q }];
    setMsgs(convo);
    const env = { cache: {}, pages, navigate: onNavigate, openCase: onOpenCase, dataChanged: onDataChanged,
      confirm: (t) => new Promise(res => setConfirmReq({ text: t, res })) };
    try {
      setStatus('กำลังค้นข้อมูลที่เกี่ยวข้อง…');
      const grounding = await aiGrounding(q, currentCaseId).catch(() => ({}));
      for (let round = 0; round < 6; round++) {
        setStatus('กำลังคิด…');
        const form = aiFormStore.active();
        const ctx = { pages: (pages || []).map(p => ({ v: p.v, l: p.l })), current_view: currentView || '', grounding,
          form: form ? { ...aiFormPayload(form), values: form.values, context: typeof form.context === 'string' ? form.context : undefined } : undefined };
        const wire = convo.filter(m => !m.ui).slice(-30).map(m => m.role === 'tool'
          ? { role: 'tool', tool_call_id: m.tool_call_id, content: m.content }
          : { role: m.role, content: m.content || '', tool_calls: m.tool_calls && m.tool_calls.length ? m.tool_calls : undefined });
        // ข้อความแรกต้องไม่ใช่ผลของ tool ที่ถูกตัดคู่ออก
        while (wire.length && wire[0].role !== 'user') wire.shift();
        const r = await aiApi.chat({ provider_id: sel.provider_id, model: sel.model, messages: wire, ctx });
        const am = r.message || {};
        convo = [...convo, { role: 'assistant', content: am.content || '', tool_calls: am.tool_calls || [] }];
        setMsgs(convo);
        if (!am.tool_calls || !am.tool_calls.length) break;
        for (const tc of am.tool_calls) {
          const nm = tc.function.name;
          setStatus((AI_TOOL_LABEL[nm] || nm) + '…');
          let args = {}; try { args = JSON.parse(tc.function.arguments || '{}') || {}; } catch (e) {}
          let result, ok = true;
          try { result = await aiRunTool(nm, args, env); if (result && result.error) ok = false; }
          catch (e) { ok = false; result = { error: e.message || 'เรียกใช้ไม่สำเร็จ' }; }
          let s = JSON.stringify(result === undefined ? null : result);
          if (s.length > 12000) s = s.slice(0, 12000) + '…(ตัดทอน)';
          convo = [...convo, { role: 'tool', tool_call_id: tc.id, name: nm, ok, content: s }];
          setMsgs(convo);
        }
      }
    } catch (e) { setErr(e.message || 'เกิดข้อผิดพลาด'); }
    setStatus(''); setBusy(false); setConfirmReq(null);
  };

  const clear = () => { if (busy) return; setMsgs([]); setErr(''); };
  const suggestions = activeForm
    ? ['ช่วยกรอกแบบฟอร์มนี้จากข้อมูลที่มี', 'ควรตรวจสอบอะไรก่อนบันทึกแบบฟอร์มนี้']
    : ['สรุปเรื่องที่เกินกำหนด SLA', 'สถิติเรื่องทั้งหมดของฉัน', 'เรื่องที่ยังไม่ได้มอบหมายมีอะไรบ้าง'];

  return (
    <>
      {!open && (
        <button type="button" className="ai-fab" onClick={() => setOpen(true)} title="ผู้ช่วย AI">
          <Icon name="sparkle" style={{width:24,height:24}}/>
        </button>
      )}
      {open && (
        <div className="ai-panel fade-in" role="dialog" aria-label="ผู้ช่วย AI">
          <div className="ai-panel-h">
            <div className="vcenter" style={{gap:8,minWidth:0,flex:1}}>
              <span className="ai-badge"><Icon name="sparkle" style={{width:16,height:16}}/></span>
              <div style={{minWidth:0,flex:1}}>
                <div style={{fontWeight:700,fontSize:14}}>ผู้ช่วย AI</div>
                <AiModelPicker providers={providers} sel={sel} setSel={setSel} compact/>
              </div>
            </div>
            <button type="button" className="icon-btn" style={{width:30,height:30}} title="ล้างบทสนทนา" onClick={clear} disabled={busy}><Icon name="trash" style={{width:15,height:15}}/></button>
            <button type="button" className="icon-btn" style={{width:30,height:30}} title="ปิด" onClick={() => setOpen(false)}><Icon name="x" style={{width:16,height:16}}/></button>
          </div>
          <div className="ai-panel-b" ref={bodyRef}>
            {msgs.length === 0 && (
              <div className="ai-empty">
                <div style={{fontWeight:600,marginBottom:4}}>สวัสดีครับ คุณ{(user && user.display_name) || ''}</div>
                <div className="faint sm">ถามเรื่องในระบบ ให้ช่วยสรุป ค้นหา หรือช่วยกรอกแบบฟอร์มได้ — ผู้ช่วยเข้าถึงข้อมูลได้เท่าที่สิทธิ์ของคุณอนุญาต</div>
                {activeForm && <div className="badge badge-maroon" style={{marginTop:10}}><Icon name="edit" style={{width:12,height:12}}/> แบบฟอร์มที่เปิดอยู่: {activeForm.title}</div>}
                <div style={{display:'flex',flexDirection:'column',gap:6,marginTop:12}}>
                  {suggestions.map(s => <button type="button" key={s} className="ai-sugg" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m, i) => {
              if (m.role === 'user') return <div key={i} className="ai-msg ai-user">{m.content}</div>;
              if (m.role === 'tool') return (
                <div key={i} className={"ai-tool" + (m.ok === false ? " bad" : "")}>
                  <Icon name={m.ok === false ? "alert" : "check"} style={{width:12,height:12}}/> {AI_TOOL_LABEL[m.name] || m.name}{m.ok === false ? ' — ไม่สำเร็จ' : ''}
                </div>);
              if (!m.content) return null;
              const refs = aiCaseRefs(m.content);
              return (
                <React.Fragment key={i}>
                  <div className="ai-msg ai-bot" dangerouslySetInnerHTML={{ __html: aiMarkdown(m.content) }}/>
                  {refs.length > 0 && onOpenCase && (
                    <div className="ai-refs">
                      {refs.map(id => (
                        <button type="button" key={id} className="ai-ref" title={aiKnownCases.get(id) || id} onClick={() => onOpenCase(id)}>
                          <Icon name="eye" style={{width:13,height:13}}/> เปิดเรื่อง <b>{id}</b>
                          {aiKnownCases.get(id) && <span className="ai-ref-sub">{aiKnownCases.get(id)}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </React.Fragment>);
            })}
            {confirmReq && (
              <div className="ai-confirm">
                <div style={{whiteSpace:'pre-wrap',marginBottom:8}}>{confirmReq.text}</div>
                <div className="vcenter" style={{gap:6,justifyContent:'flex-end'}}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { confirmReq.res(false); setConfirmReq(null); }}>ยกเลิก</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => { confirmReq.res(true); setConfirmReq(null); }}>ยืนยัน</button>
                </div>
              </div>
            )}
            {busy && !confirmReq && <div className="ai-typing"><span></span><span></span><span></span> <span className="faint tiny">{status}</span></div>}
            {err && <div className="notice notice-err" style={{margin:0,fontSize:13}}><Icon name="alert"/><div>{err}</div></div>}
          </div>
          <div className="ai-panel-f">
            {(speech.listening || speech.error) && <div className={"tiny " + (speech.error ? "" : "faint")} style={{padding:'0 4px 6px',color: speech.error ? 'var(--danger)' : undefined}}>
              {speech.error || ('กำลังฟัง… ' + (speech.interim || ''))}</div>}
            <div className="vcenter" style={{gap:6,alignItems:'flex-end'}}>
              <textarea ref={inputRef} className="textarea ai-input" rows={1} value={text} placeholder="พิมพ์ข้อความ หรือกดไมค์เพื่อพูด…"
                onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}/>
              <AiMicButton speech={speech}/>
              <button type="button" className="btn btn-primary" style={{padding:'0 12px',height:34,flexShrink:0}} disabled={busy || !text.trim()} onClick={() => send()} title="ส่ง">
                <Icon name="send" style={{width:16,height:16}}/>
              </button>
            </div>
            <div className="faint" style={{fontSize:10.5,marginTop:5,textAlign:'center',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}
              title="AI อาจให้ข้อมูลคลาดเคลื่อน โปรดตรวจสอบก่อนนำไปใช้ · ข้อความที่พิมพ์ถูกส่งไปยังผู้ให้บริการ AI ภายนอก">AI อาจคลาดเคลื่อน โปรดตรวจสอบ · ข้อความส่งถึงผู้ให้บริการภายนอก</div>
          </div>
        </div>
      )}
    </>
  );
}

/* ================================================================
   ปุ่ม "AI ช่วยกรอก" ในแบบฟอร์ม
   spec: { id, title, fields:[{key,label,hint?,options?}], values, apply(patch), context?: string | () => Promise<string>, inputHint? }
   ================================================================ */
function AiAssistButton(props) {
  useAiForm(props);
  const providers = useAiProviders();
  const [open, setOpen] = useState(false);
  if (!providers || providers.length === 0) return null;
  return (
    <>
      <button type="button" className={"btn btn-sm ai-assist-btn " + (props.className || "")} style={props.style} onClick={() => setOpen(true)} title="ให้ AI ช่วยกรอกและให้ข้อเสนอแนะ">
        <Icon name="sparkle" style={{width:14,height:14}}/> {props.label || 'AI ช่วยกรอก'}
      </button>
      {open && ReactDOM.createPortal(<AiFormAssistModal spec={props} providers={providers} onClose={() => setOpen(false)}/>, document.body)}
    </>
  );
}

function AiFormAssistModal({ spec, providers, onClose }) {
  const [sel, setSel] = useAiSelection(providers);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState(null);      // {values, advice}
  const [pick, setPick] = useState({});
  const speech = useAiSpeech(t => setInput(s => (s ? s.trimEnd() + ' ' : '') + t));

  const run = async () => {
    if (!sel) return;
    speech.stop(); setBusy(true); setErr(''); setRes(null);
    try {
      let context = spec.context;
      if (typeof context === 'function') context = await context();
      const r = await aiApi.form({ provider_id: sel.provider_id, model: sel.model, form: aiFormPayload(spec),
        values: spec.values || {}, context: context || '', input, files: (spec.files || []).slice(0, 8) });
      const vals = {};
      for (const f of spec.fields) {
        const v = aiCoerce(f, (r.values || {})[f.key]);
        if (v !== undefined && String(v) !== String((spec.values || {})[f.key] ?? '')) vals[f.key] = v;
      }
      setRes({ values: vals, advice: r.advice || '', notes: r.notes || [] });
      setPick(Object.fromEntries(Object.keys(vals).map(k => [k, true])));
    } catch (e) { setErr(e.message || 'เกิดข้อผิดพลาด'); }
    setBusy(false);
  };
  const apply = () => {
    const patch = {};
    Object.entries(res.values).forEach(([k, v]) => { if (pick[k]) patch[k] = v; });
    if (Object.keys(patch).length) spec.apply(patch);
    onClose();
  };
  const nPick = res ? Object.keys(res.values).filter(k => pick[k]).length : 0;

  return (
    <div className="overlay" style={{zIndex:300}} onClick={e => e.stopPropagation()}>
      <div className="modal" style={{maxWidth:640}}>
        <div className="modal-h">
          <div className="vcenter" style={{gap:8}}><span className="ai-badge"><Icon name="sparkle" style={{width:16,height:16}}/></span>
            <div><h3 style={{fontSize:16}}>AI ช่วยกรอก</h3><div className="faint tiny">{spec.title}</div></div></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:12}}>
          <div className="field" style={{margin:0}}>
            <label className="vcenter between"><span>ข้อมูลให้ AI อ่าน</span><AiModelPicker providers={providers} sel={sel} setSel={setSel}/></label>
            <div style={{position:'relative'}}>
              <textarea className="textarea" rows={5} value={input} onChange={e => setInput(e.target.value)} style={{paddingRight:46}}
                placeholder={spec.inputHint || 'วางข้อความจากเอกสาร หรือพิมพ์/พูดสิ่งที่ต้องการ เช่น "สรุปหัวข้อและรายละเอียดจากหนังสือนี้" — เว้นว่างได้ AI จะเสนอจากข้อมูลที่มี'}/>
              <div style={{position:'absolute',right:6,top:6}}><AiMicButton speech={speech}/></div>
            </div>
            {(speech.listening || speech.error) && <span className="faint tiny" style={{display:"block",marginTop:4,color: speech.error ? 'var(--danger)' : undefined}}>{speech.error || ('กำลังฟัง… ' + (speech.interim || ''))}</span>}
          </div>
          <div className="vcenter" style={{justifyContent:'flex-end'}}>
            <button type="button" className="btn btn-primary" onClick={run} disabled={busy || !sel}>
              <Icon name="sparkle" style={{width:15,height:15}}/> {busy ? 'กำลังวิเคราะห์…' : (res ? 'วิเคราะห์ใหม่' : 'ให้ AI วิเคราะห์')}
            </button>
          </div>
          {err && <div className="notice notice-err" style={{margin:0}}><Icon name="alert"/><div>{err}</div></div>}
          {res && <>
            {Object.keys(res.values).length > 0 ? (
              <table className="table" style={{fontSize:13}}>
                <thead><tr><th style={{width:34}}></th><th>ช่อง</th><th>ค่าที่ AI เสนอ</th></tr></thead>
                <tbody>
                  {spec.fields.filter(f => res.values[f.key] !== undefined).map(f => (
                    <tr key={f.key} style={{cursor:'pointer'}} onClick={() => setPick(p => ({ ...p, [f.key]: !p[f.key] }))}>
                      <td style={{verticalAlign:'top'}}><input type="checkbox" checked={!!pick[f.key]} readOnly/></td>
                      <td className="muted" style={{verticalAlign:'top',whiteSpace:'nowrap'}}>{f.label}</td>
                      <td style={{whiteSpace:'pre-wrap',wordBreak:'break-word'}}>
                        {aiShowVal(f, res.values[f.key])}
                        {(spec.values || {})[f.key] ? <div className="faint tiny">เดิม: {aiShowVal(f, spec.values[f.key])}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <div className="faint sm">AI ไม่ได้เสนอค่าใหม่ให้แบบฟอร์มนี้</div>}
            {res.advice && (
              <div className="ai-advice">
                <div className="vcenter" style={{gap:6,fontWeight:600,marginBottom:4}}><Icon name="info" style={{width:15,height:15}}/> ข้อเสนอแนะประกอบการตัดสินใจ</div>
                <div className="sm" dangerouslySetInnerHTML={{ __html: aiMarkdown(res.advice) }}/>
              </div>
            )}
            {(res.notes || []).map((n, i) => <div key={i} className="faint tiny vcenter" style={{gap:5}}><Icon name="info" style={{width:12,height:12,flexShrink:0}}/>{n}</div>)}
            <div className="faint tiny">ค่าที่เลือกจะถูกกรอกลงแบบฟอร์ม — โปรดตรวจสอบความถูกต้องก่อนกดบันทึกทุกครั้ง</div>
          </>}
        </div>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>ปิด</button>
          {res && Object.keys(res.values).length > 0 &&
            <button type="button" className="btn btn-primary" onClick={apply} disabled={!nPick}><Icon name="check" style={{width:15,height:15}}/> ใช้ค่าที่เลือก ({nPick})</button>}
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   หน้าตั้งค่า AI (admin)
   ================================================================ */
const AI_PRESETS = [
  { k:'openrouter', l:'OpenRouter', type:'openai', base_url:'https://openrouter.ai/api/v1', hint:'คีย์จาก openrouter.ai/keys — เข้าถึงโมเดลหลายค่ายในที่เดียว' },
  { k:'gemini', l:'Google AI Studio (Gemini)', type:'gemini', base_url:'https://generativelanguage.googleapis.com/v1beta/openai', hint:'คีย์จาก aistudio.google.com/apikey' },
  { k:'thaillm', l:'ThaiLLM', type:'openai', base_url:'http://thaillm.or.th/api/v1', extra_headers:'apikey: {API_KEY}', hint:'OpenAI-compatible ของ ThaiLLM — ส่งคีย์ทั้งแบบ Bearer และ header apikey' },
  { k:'custom', l:'OpenAI-compatible อื่น ๆ', type:'openai', base_url:'', hint:'เช่น OpenAI, vLLM, Ollama (http://host:11434/v1), LM Studio, LiteLLM' },
];

function AiSettingsPage({ embedded }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null);      // null | {} (ใหม่) | provider
  const [testing, setTesting] = useState(null);
  const load = () => aiApi.adminList().then(setList).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const changed = () => { load(); aiLoadProviders(true); };

  const toggle = async (p) => {
    try { await aiApi.adminUpdate(p.id, { active: !p.active }); changed(); } catch (e) { alert(e.message); }
  };
  const remove = async (p) => {
    if (!confirm(`ลบการเชื่อมต่อ "${p.name}"?`)) return;
    try { await aiApi.adminDelete(p.id); changed(); } catch (e) { alert(e.message); }
  };
  const quickTest = async (p) => {
    setTesting(p.id);
    try { await aiApi.adminTest(p.id); } catch (e) { alert(e.message); }
    setTesting(null); load();
  };
  const fmt = ts => ts ? new Date(String(ts).replace(' ', 'T')).toLocaleString('th-TH', { dateStyle:'medium', timeStyle:'short' }) : '';

  return (
    <div className="fade-in">
      {embedded ? (
        <div className="between" style={{gap:12,marginBottom:14,flexWrap:'wrap'}}>
          <div className="muted sm">เชื่อมต่อผู้ให้บริการ LLM สำหรับผู้ช่วย AI — เปิด/ปิดได้ทีละการเชื่อมต่อ และเลือกโมเดลที่อนุญาตให้ผู้ใช้เลือก</div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEdit({})}><Icon name="plus" style={{width:15,height:15}}/> เพิ่มการเชื่อมต่อ</button>
        </div>
      ) : (
        <PageHead title="ตั้งค่าระบบ — ผู้ช่วย AI" sub="เชื่อมต่อผู้ให้บริการ LLM สำหรับผู้ช่วย AI — เปิด/ปิดได้ทีละการเชื่อมต่อ และเลือกโมเดลที่อนุญาตให้ผู้ใช้เลือก">
          <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" style={{width:16,height:16}}/> เพิ่มการเชื่อมต่อ</button>
        </PageHead>
      )}
      <div className="notice notice-info" style={{marginBottom:14}}><Icon name="shield"/><div className="sm">
        API key เก็บเข้ารหัสฝั่งเซิร์ฟเวอร์และไม่ถูกส่งไปยังเบราว์เซอร์ · ผู้ช่วยเรียกข้อมูลผ่าน API เดิมของระบบด้วยสิทธิ์ของผู้ใช้แต่ละคน ·
        ข้อความสนทนาและข้อมูลที่ผู้ช่วยอ่านจะถูกส่งไปยังผู้ให้บริการที่เลือก — ควรเลือกผู้ให้บริการที่สอดคล้องกับนโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA) ของหน่วยงาน
      </div></div>
      {err && <div className="notice notice-err" style={{marginBottom:12}}><Icon name="alert"/><div>{err}</div></div>}
      {list === null ? <SkeletonRows rows={3}/> : list.length === 0 ? (
        <div className="card card-pad" style={{textAlign:'center',padding:40}}>
          <Icon name="sparkle" style={{width:34,height:34,color:'var(--maroon)',margin:'0 auto 10px'}}/>
          <div style={{fontWeight:600}}>ยังไม่มีการเชื่อมต่อ AI</div>
          <div className="faint sm" style={{marginTop:4}}>เพิ่ม OpenRouter, Google AI Studio, ThaiLLM หรือเซิร์ฟเวอร์ OpenAI-compatible อื่น ๆ</div>
          <button type="button" className="btn btn-primary" style={{marginTop:14}} onClick={() => setEdit({})}><Icon name="plus" style={{width:16,height:16}}/> เพิ่มการเชื่อมต่อ</button>
        </div>
      ) : (
        <div style={{display:'grid',gap:12}}>
          {list.map(p => (
            <div key={p.id} className="card card-pad" style={{display:'flex',gap:16,alignItems:'flex-start',flexWrap:'wrap',opacity: p.active ? 1 : .75}}>
              <div style={{flex:'1 1 320px',minWidth:0}}>
                <div className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
                  <b style={{fontSize:15}}>{p.name}</b>
                  <span className="badge">{p.type === 'gemini' ? 'Gemini' : 'OpenAI-compatible'}</span>
                  {p.active ? <span className="badge badge-ok">เปิดใช้งาน</span> : <span className="badge">ปิด</span>}
                  {!p.supports_tools && <span className="badge badge-warn" title="ผู้ช่วยจะตอบได้แต่เรียกข้อมูลในระบบไม่ได้">ไม่ใช้ tool calling</span>}
                </div>
                <div className="faint tiny" style={{marginTop:4,wordBreak:'break-all'}}>{p.base_url} · {p.has_key ? 'API key ' + p.key_hint : (p.key_unreadable ? <span style={{color:'var(--danger)'}}>อ่าน API key ไม่ได้ (คีย์เข้ารหัสเปลี่ยน) — กรุณาใส่ใหม่</span> : 'ไม่มี API key')}</div>
                <div className="sm" style={{marginTop:8}}>
                  โมเดลที่เปิดให้เลือก: {p.enabled_models.length
                    ? p.enabled_models.slice(0, 6).map(m => { const cb = AI_CAP_BADGE[(p.model_caps || {})[m]]; return <span key={m} className="badge badge-info" style={{fontSize:11,marginRight:4}}>{m}{m === p.default_model ? ' ★' : ''}{cb ? ' · ' + cb.l : ''}</span>; })
                    : <span style={{color:'var(--danger)'}}>ยังไม่ได้เลือก — ผู้ใช้จะยังไม่เห็นการเชื่อมต่อนี้</span>}
                  {p.enabled_models.length > 6 && <span className="faint tiny">+{p.enabled_models.length - 6}</span>}
                </div>
                {p.last_test_at && <div className="tiny" style={{marginTop:6,color: p.last_test_ok ? 'var(--ok)' : 'var(--danger)'}}>
                  <Icon name={p.last_test_ok ? 'checkCircle' : 'alert'} style={{width:12,height:12,verticalAlign:'-2px'}}/> ทดสอบล่าสุด {fmt(p.last_test_at)} — {p.last_test_msg}</div>}
              </div>
              <div className="vcenter" style={{gap:6,flexWrap:'wrap'}}>
                <label className="vcenter" style={{gap:6,cursor:'pointer',fontSize:13,marginRight:6}}>
                  <input type="checkbox" checked={p.active} onChange={() => toggle(p)}/> เปิดใช้งาน</label>
                <button type="button" className="btn btn-outline btn-sm" disabled={testing === p.id} onClick={() => quickTest(p)}><Icon name="plug" style={{width:14,height:14}}/> {testing === p.id ? 'กำลังทดสอบ…' : 'ทดสอบการเชื่อมต่อ'}</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setEdit(p)}><Icon name="edit" style={{width:14,height:14}}/> แก้ไข / เลือกโมเดล</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(p)} title="ลบ"><Icon name="trash" style={{width:14,height:14}}/></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <AiProviderModal prov={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); changed(); }}/>}
    </div>
  );
}

/* ความสามารถโมเดล — ต้องตรงกับ ai_guess_cap() ใน api/_ai.php */
const AI_CAP_OPTS = [
  { v:'chat',   l:'แชต (ข้อความ)',  hint:'สนทนา/วิเคราะห์ข้อความ อ่านรูปไม่ได้' },
  { v:'vision', l:'แชต + อ่านรูป', hint:'สนทนาและอ่านรูปภาพ/เอกสารสแกนได้เอง' },
  { v:'ocr',    l:'OCR',            hint:'ถอดข้อความจากรูปเท่านั้น — ไม่แสดงในหน้าต่างแชต ระบบใช้อ่านไฟล์แนบให้โมเดลแชต' },
];
function aiGuessCap(model) {
  const m = String(model || '').toLowerCase();
  if (/ocr/.test(m)) return 'ocr';
  if (/vision|[-_.\/]vl\b|\bvl[-_.]|-vl-|gpt-4o|gpt-4\.1|gpt-5|chatgpt-4o|\bo[34]\b|gemini|gemma-?3|claude|llava|pixtral|llama-?4|llama-3\.2-(11|90)b|internvl|minicpm-v|molmo|phi-?[34].*vision|mistral-(small|medium)-3|grok-(2-vision|4)|typhoon.*vision/.test(m)) return 'vision';
  return 'chat';
}
const AI_CAP_BADGE = { vision: { l:'อ่านรูป', c:'badge-ok' }, ocr: { l:'OCR', c:'badge-warn' } };

function AiProviderModal({ prov, onClose, onSaved }) {
  const isNew = !prov.id;
  const [id, setId] = useState(prov.id || null);
  const [f, setF] = useState({
    name: prov.name || '', type: prov.type || 'openai', base_url: prov.base_url || '', api_key: '', clear_key: false,
    extra_headers: prov.extra_headers || '', supports_tools: prov.supports_tools !== false, active: prov.active ?? true,
  });
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));
  const [preset, setPreset] = useState(isNew ? '' : null);
  const [models, setModels] = useState(prov.available_models || []);
  const [enabled, setEnabled] = useState(prov.enabled_models || []);
  const [defModel, setDefModel] = useState(prov.default_model || '');
  const [caps, setCaps] = useState(prov.model_caps || {});
  const capOf = (m) => caps[m] || aiGuessCap(m);
  const chatEnabled = enabled.filter(m => capOf(m) !== 'ocr');
  const [q, setQ] = useState('');
  const [onlyOn, setOnlyOn] = useState(false);
  const [test, setTest] = useState(null);       // {ok,msg}
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [ping, setPing] = useState(null);
  const [showAdv, setShowAdv] = useState(!!prov.extra_headers);

  const pickPreset = (p) => {
    setPreset(p.k);
    setF(s => ({ ...s, type: p.type, base_url: p.base_url, extra_headers: p.extra_headers || '', name: s.name || (p.k === 'custom' ? '' : p.l) }));
    if (p.extra_headers) setShowAdv(true);
  };
  const payload = () => ({
    name: f.name, type: f.type, base_url: f.base_url, extra_headers: f.extra_headers, supports_tools: f.supports_tools, active: f.active,
    enabled_models: enabled, default_model: chatEnabled.includes(defModel) ? defModel : (chatEnabled[0] || ''),
    model_caps: Object.fromEntries(enabled.map(m => [m, capOf(m)])),
    ...(f.api_key.trim() ? { api_key: f.api_key.trim() } : {}), ...(f.clear_key ? { clear_key: true } : {}),
  });
  const doTest = async () => {
    setBusy('test'); setTest(null); setErr('');
    try {
      const r = await aiApi.adminTest(id, { type: f.type, base_url: f.base_url, extra_headers: f.extra_headers, api_key: f.api_key.trim() });
      setTest({ ok: r.ok, msg: r.msg });
      if (r.ok) setModels(r.models);
    } catch (e) { setTest({ ok: false, msg: e.message }); }
    setBusy('');
  };
  const save = async (close = true) => {
    setBusy('save'); setErr('');
    try {
      const r = id ? await aiApi.adminUpdate(id, payload()) : await aiApi.adminCreate(payload());
      setId(r.id); set('api_key', ''); set('clear_key', false);
      if (close) onSaved(r);
      setBusy(''); return r;
    } catch (e) { setErr(e.message); setBusy(''); return null; }
  };
  const doPing = async (pm) => {
    const m = pm || (chatEnabled.includes(defModel) ? defModel : chatEnabled[0]) || enabled[0];
    if (!m) return;
    setPing({ busy: true, model: m });
    const r = await save(false);
    if (!r) { setPing(null); return; }
    try { setPing({ ...(await aiApi.adminPing(r.id, m)), model: m }); } catch (e) { setPing({ ok: false, msg: e.message, model: m }); }
  };

  const kw = q.trim().toLowerCase();
  const shown = models.filter(m => (!onlyOn || enabled.includes(m.id)) && (!kw || m.id.toLowerCase().includes(kw) || (m.name || '').toLowerCase().includes(kw)));
  const extra = enabled.filter(m => !models.some(x => x.id === m));   // โมเดลที่เปิดไว้แต่ไม่อยู่ในรายการล่าสุด
  const toggleM = (m) => setEnabled(e => e.includes(m) ? e.filter(x => x !== m) : [...e, m]);
  const curPreset = AI_PRESETS.find(p => p.k === preset);
  const canSave = f.name.trim() && (f.base_url.trim() || f.type === 'gemini');

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:760}}>
        <div className="modal-h">
          <div className="vcenter" style={{gap:8}}><Icon name="plug" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>{isNew && !id ? 'เพิ่มการเชื่อมต่อ AI' : 'แก้ไขการเชื่อมต่อ AI'}</h3></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={!!busy}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {isNew && !id && (
            <div className="field" style={{margin:0}}><label>ผู้ให้บริการ</label>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:8}}>
                {AI_PRESETS.map(p => (
                  <button key={p.k} type="button" className={"choice " + (preset === p.k ? "active" : "")} style={{textAlign:'left',padding:'10px 12px'}} onClick={() => pickPreset(p)}>
                    <div><div className="ct" style={{fontSize:13.5}}>{p.l}</div></div>
                  </button>
                ))}
              </div>
              {curPreset && <span className="faint tiny" style={{display:"block",marginTop:4}}>{curPreset.hint}</span>}
            </div>
          )}
          {(preset !== '' || !isNew || id) && <>
            <div className="form-grid" style={{gridTemplateColumns:'1fr 1fr',gap:12}}>
              <div className="field" style={{margin:0}}><label>ชื่อการเชื่อมต่อ <span className="req">*</span></label>
                <input className="input" value={f.name} onChange={e => set('name', e.target.value)} placeholder="เช่น OpenRouter (หน่วยงาน)"/></div>
              <div className="field" style={{margin:0}}><label>ชนิด API</label>
                <select className="select" value={f.type} onChange={e => set('type', e.target.value)}>
                  <option value="openai">OpenAI-compatible</option>
                  <option value="gemini">Google AI Studio (Gemini)</option>
                </select></div>
            </div>
            <div className="field" style={{margin:0}}><label>Base URL {f.type !== 'gemini' && <span className="req">*</span>}</label>
              <input className="input" value={f.base_url} onChange={e => set('base_url', e.target.value)} placeholder={f.type === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta/openai' : 'https://…/v1'} style={{fontFamily:'monospace',fontSize:13}}/>
              <span className="faint tiny" style={{display:"block",marginTop:4}}>ระบบเรียก {(f.base_url || '…').replace(/\/$/, '')}/models และ /chat/completions</span></div>
            <div className="field" style={{margin:0}}><label>API key</label>
              <input className="input" type="password" autoComplete="new-password" value={f.api_key} onChange={e => set('api_key', e.target.value)}
                placeholder={prov.has_key && !f.clear_key ? `${prov.key_hint} — เว้นว่างเพื่อใช้คีย์เดิม` : 'วาง API key (เว้นว่างได้ถ้าเซิร์ฟเวอร์ไม่ต้องใช้คีย์)'}/>
              {prov.has_key && <label className="vcenter tiny" style={{gap:6,marginTop:4,cursor:'pointer'}}><input type="checkbox" checked={f.clear_key} onChange={e => set('clear_key', e.target.checked)}/> ลบคีย์เดิม</label>}
            </div>
            <div className="vcenter" style={{gap:18,flexWrap:'wrap'}}>
              <label className="vcenter sm" style={{gap:6,cursor:'pointer'}}><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)}/> เปิดใช้งาน</label>
              <label className="vcenter sm" style={{gap:6,cursor:'pointer'}} title="ปิดถ้าโมเดลไม่รองรับ function/tool calling"><input type="checkbox" checked={f.supports_tools} onChange={e => set('supports_tools', e.target.checked)}/> ใช้ tool calling (ให้ผู้ช่วยเรียกข้อมูลในระบบ)</label>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAdv(s => !s)}>{showAdv ? 'ซ่อน' : 'แสดง'}ตั้งค่าขั้นสูง</button>
            </div>
            {showAdv && <div className="field" style={{margin:0}}><label>Header เพิ่มเติม</label>
              <textarea className="textarea" rows={2} value={f.extra_headers} onChange={e => set('extra_headers', e.target.value)} style={{fontFamily:'monospace',fontSize:12.5}} placeholder={'Header-Name: value\napikey: {API_KEY}'}/>
              <span className="faint tiny" style={{display:"block",marginTop:4}}>ทีละบรรทัด — {'{API_KEY}'} จะถูกแทนด้วยคีย์ · ระบบส่ง Authorization: Bearer ให้อัตโนมัติอยู่แล้ว</span></div>}

            <div style={{borderTop:'1px solid var(--line)',paddingTop:14}}>
              <div className="vcenter between" style={{gap:10,flexWrap:'wrap'}}>
                <div><b>โมเดล</b> <span className="faint sm">— เลือกโมเดลที่อนุญาตให้ผู้ใช้เลือกในหน้าต่างแชต</span></div>
                <button type="button" className="btn btn-outline btn-sm" onClick={doTest} disabled={busy === 'test' || !(f.base_url.trim() || f.type === 'gemini')}>
                  <Icon name="plug" style={{width:14,height:14}}/> {busy === 'test' ? 'กำลังทดสอบ…' : 'ทดสอบการเชื่อมต่อ'}</button>
              </div>
              {test && <div className={"notice " + (test.ok ? "notice-ok" : "notice-err")} style={{margin:'10px 0 0'}}><Icon name={test.ok ? 'checkCircle' : 'alert'}/><div className="sm">{test.msg}</div></div>}
              {models.length > 0 && <>
                <div className="vcenter" style={{gap:8,margin:'10px 0 8px',flexWrap:'wrap'}}>
                  <input className="input" style={{flex:'1 1 200px'}} placeholder={`ค้นหาโมเดล (${models.length})…`} value={q} onChange={e => setQ(e.target.value)}/>
                  <label className="vcenter tiny" style={{gap:4,cursor:'pointer'}}><input type="checkbox" checked={onlyOn} onChange={e => setOnlyOn(e.target.checked)}/> เฉพาะที่เลือก</label>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEnabled(e => [...new Set([...e, ...shown.map(m => m.id)])])}>เลือกที่แสดง</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEnabled([])}>ล้าง</button>
                </div>
                <div style={{maxHeight:240,overflowY:'auto',border:'1px solid var(--line)',borderRadius:8}}>
                  {shown.slice(0, 400).map(m => (
                    <label key={m.id} className="vcenter ai-model-row" style={{gap:8}}>
                      <input type="checkbox" checked={enabled.includes(m.id)} onChange={() => toggleM(m.id)}/>
                      <span style={{fontFamily:'monospace',fontSize:12.5,wordBreak:'break-all'}}>{m.id}</span>
                      {m.name && <span className="faint tiny">{m.name}</span>}
                      {AI_CAP_BADGE[capOf(m.id)] && <span className={"badge " + AI_CAP_BADGE[capOf(m.id)].c} style={{fontSize:10.5,marginLeft:'auto'}}>{AI_CAP_BADGE[capOf(m.id)].l}</span>}
                    </label>
                  ))}
                  {shown.length === 0 && <div className="faint sm" style={{padding:12}}>ไม่พบโมเดล</div>}
                  {shown.length > 400 && <div className="faint tiny" style={{padding:8}}>แสดง 400 รายการแรก — พิมพ์ค้นหาเพื่อกรอง</div>}
                </div>
              </>}
              {models.length === 0 && !test && <div className="faint sm" style={{marginTop:8}}>กด "ทดสอบการเชื่อมต่อ" เพื่อดึงรายชื่อโมเดลจากผู้ให้บริการ</div>}
              {extra.length > 0 && <div className="tiny" style={{marginTop:6}}>เปิดไว้แต่ไม่พบในรายการล่าสุด: {extra.map(m => <span key={m} className="badge" style={{fontSize:11,marginRight:4,cursor:'pointer'}} onClick={() => toggleM(m)} title="คลิกเพื่อเอาออก">{m} ✕</span>)}</div>}
              {enabled.length > 0 && (
                <div style={{marginTop:12}}>
                  <div className="sm" style={{fontWeight:600}}>ความสามารถของโมเดลที่เลือก</div>
                  <div className="faint tiny" style={{marginBottom:6}}>ระบบเดาจากชื่อโมเดลให้ก่อน — แก้ได้ · โมเดล OCR จะไม่แสดงในหน้าต่างแชต แต่ใช้ถอดข้อความจากรูป/เอกสารสแกนที่แนบ ก่อนส่งให้โมเดลแชตวิเคราะห์ (ใช้กับโมเดลแชตทุกการเชื่อมต่อ)</div>
                  <div style={{border:'1px solid var(--line)',borderRadius:8,maxHeight:220,overflowY:'auto'}}>
                    {enabled.map(m => (
                      <div key={m} className="vcenter ai-model-row" style={{gap:8}}>
                        <span style={{fontFamily:'monospace',fontSize:12.5,wordBreak:'break-all',flex:1}}>{m}{m === defModel && capOf(m) !== 'ocr' ? ' ★' : ''}</span>
                        <select className="select" style={{width:150,padding:'3px 8px',fontSize:12.5}} value={capOf(m)} title={(AI_CAP_OPTS.find(o => o.v === capOf(m)) || {}).hint}
                          onChange={e => setCaps(c => ({ ...c, [m]: e.target.value }))}>
                          {AI_CAP_OPTS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                        </select>
                        <button type="button" className="btn btn-ghost btn-sm" style={{padding:'2px 8px'}} onClick={() => doPing(m)} disabled={!!busy || (ping && ping.busy) || !canSave}
                          title={capOf(m) === 'ocr' ? 'บันทึกแล้วส่งรูปข้อความทดสอบให้ถอด' : 'บันทึกแล้วส่งข้อความทดสอบ'}>ทดสอบ</button>
                      </div>
                    ))}
                  </div>
                  {ping && <div className="tiny" style={{marginTop:6,color: ping.busy ? undefined : (ping.ok ? 'var(--ok)' : 'var(--danger)')}}>
                    <span style={{fontFamily:'monospace'}}>{ping.model}</span>: {ping.busy ? 'กำลังทดสอบโมเดล…' : (ping.ok ? `ตอบกลับ (${ping.ms} ms): ${ping.reply}` : ping.msg)}</div>}
                  {chatEnabled.length > 0 ? (
                    <div className="vcenter" style={{gap:8,marginTop:10,flexWrap:'wrap'}}>
                      <span className="sm">โมเดลแชตเริ่มต้น</span>
                      <select className="select" style={{flex:'1 1 220px',maxWidth:360}} value={chatEnabled.includes(defModel) ? defModel : chatEnabled[0]} onChange={e => setDefModel(e.target.value)}>
                        {chatEnabled.map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  ) : <div className="faint tiny" style={{marginTop:8}}>การเชื่อมต่อนี้มีเฉพาะโมเดล OCR — จะไม่แสดงในหน้าต่างแชต แต่ใช้อ่านไฟล์แนบให้โมเดลแชตของการเชื่อมต่ออื่น</div>}
                </div>
              )}
            </div>
          </>}
          {err && <div className="notice notice-err" style={{margin:0}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={!!busy}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={!!busy || !canSave}><Icon name="save" style={{width:15,height:15}}/> {busy === 'save' ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { aiApi, AiChatWidget, AiAssistButton, AiFormAssistModal, AiSettingsPage, useAiForm, useAiSpeech, aiMarkdown });
