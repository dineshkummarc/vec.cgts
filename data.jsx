/* ============================================================
   data.jsx — ไอคอน, constants, helpers, API client
   ============================================================ */
const { useState, useEffect, useRef, useMemo, useCallback,
        createContext, useContext } = React;

/* ---------------- Icons (line / stroke) ---------------- */
const P = {
  home: "M3 11l9-8 9 8M5 9.5V21h14V9.5",
  file: "M14 3v5h5M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
  filePlus: "M14 3v5h5M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM12 12v6M9 15h6",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5.5L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.5A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.5z",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  user: "M20 21a8 8 0 1 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13A4 4 0 0 1 16 11",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  shieldCheck: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  gavel: "M14 13l-7.5 7.5a2.12 2.12 0 0 1-3-3L11 10M14.5 5.5l4 4M8.5 8.5l7-7 4 4-7 7zM3 21h9",
  scale: "M12 3v18M7 7l-4 7h8zM17 7l4 7h-8zM4 21h16M8 7h8",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  check: "M20 6L9 17l-5-5",
  checkCircle: "M22 11.5V12a10 10 0 1 1-5.9-9.1M22 4L12 14.1l-3-3",
  x: "M18 6L6 18M6 6l12 12",
  chevR: "M9 18l6-6-6-6",
  chevL: "M15 18l-6-6 6-6",
  chevD: "M6 9l6 6 6-6",
  arrowR: "M5 12h14M13 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  chart: "M3 3v18h18M7 16V11M12 16V7M17 16v-3",
  pie: "M21.2 15.9A10 10 0 1 1 8.1 2.8M22 12A10 10 0 0 0 12 2v10z",
  layers: "M12 2l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 17l9 5 9-5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H1a2 2 0 0 1 0-4h.1A1.6 1.6 0 0 0 2.6 7a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H7a1.6 1.6 0 0 0 1-1.5V1a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V7a1.6 1.6 0 0 0 1.5 1H23a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  mail: "M4 4h16v16H4zM22 6l-10 7L2 6",
  phone: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.7a2 2 0 0 1-.5 2.1L8 9.6a16 16 0 0 0 6 6l1.1-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.5 2.7.6a2 2 0 0 1 1.7 2z",
  pin: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  calendar: "M3 4h18v18H3zM3 9h18M8 2v4M16 2v4",
  paperclip: "M21.4 11.05l-9.2 9.2a5 5 0 0 1-7-7l9.2-9.2a3 3 0 0 1 4.3 4.3l-9.3 9.2a1 1 0 0 1-1.4-1.4l8.5-8.5",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
  google: "M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 3-4.4 3-7.5z|M12 22c2.7 0 5-.9 6.6-2.4l-3.3-2.5a6 6 0 0 1-9-3.1H3v2.6A10 10 0 0 0 12 22z|M5.3 14a6 6 0 0 1 0-3.8V7.6H3a10 10 0 0 0 0 9z|M12 6a5.4 5.4 0 0 1 3.8 1.5l2.9-2.9A10 10 0 0 0 3 7.6l3.3 2.6A6 6 0 0 1 12 6z",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeOff: "M9.9 4.2A10.7 10.7 0 0 1 12 4c6 0 10 7 10 7a18 18 0 0 1-3 3.9M6.5 6.5C3.6 8.5 2 12 2 12s4 7 10 7a9.9 9.9 0 0 0 5-1.4M9.9 14.1a3 3 0 0 0 4.2-4.2M2 2l20 20",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  upload:       "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  chevronDown:  "M6 9l6 6 6-6",
  chevronRight: "M9 18l6-6-6-6",
  alert: "M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16v-4M12 8h.01",
  flag: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7",
  forward: "M15 17l5-5-5-5M4 18v-2a4 4 0 0 1 4-4h12",
  briefcase: "M20 7h-16a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2",
  trend: "M23 6l-9.5 9.5-5-5L1 18M17 6h6v6",
  menu: "M3 12h18M3 6h18M3 18h18",
  hash: "M4 9h16M4 15h16M10 3L8 21M16 3l-2 18",
  dot: "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  building: "M3 21h18M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M19 21V11a1 1 0 0 0-1-1h-3M9 7h2M9 11h2M9 15h2",
  stamp: "M5 22h14M6 18h12v-2a3 3 0 0 0-3-3h-1l1-5a3 3 0 0 0-3-3 3 3 0 0 0-3 3l1 5H9a3 3 0 0 0-3 3z",
  share: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13",
  link: "M10 13a5 5 0 0 0 7.5.7l3-3a5 5 0 0 0-7-7.1l-1.7 1.8M14 11a5 5 0 0 0-7.5-.7l-3 3a5 5 0 0 0 7 7.1l1.7-1.8",
  clipboard: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2",
  refresh: "M23 4v6h-6M1 20v-6h6M3.5 9A9 9 0 0 1 20.5 15M20.5 15A9 9 0 0 1 3.5 9",
  save: "M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8",
  database: "M12 8c4.97 0 9-1.34 9-3s-4.03-3-9-3-9 1.34-9 3 4.03 3 9 3zM3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5M3 12c0 1.66 4 3 9 3s9-1.34 9-3",
};

function Icon({ name, style, className }) {
  const d = P[name] || P.dot;
  const paths = d.split("|");
  const isGoogle = name === "google";
  return (
    <svg className={className} style={style} viewBox="0 0 24 24" fill="none"
      stroke={isGoogle ? "none" : "currentColor"} strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round" width="20" height="20">
      {paths.map((p, i) => (
        <path key={i} d={p} fill={isGoogle ? ["#4285F4","#34A853","#FBBC05","#EA4335"][i] : "none"} />
      ))}
    </svg>
  );
}

/* ---------------- Master data (constants) ---------------- */
const STATUS = {
  received:      { label: "รับsubject",          cls: "badge-info",   step: 0, ic: "inbox",       tone: "info",   desc: "รับsubjectเข้าระบบแล้ว รอคัดกรองและลงทะเบียน" },
  screening:     { label: "คัดกรอง",            cls: "badge-warn",   step: 1, ic: "filter",      tone: "warn",   desc: "อยู่ระหว่างคัดกรอง ลงทะเบียน และเกษียนเสนอ" },
  rejected:      { label: "ไม่รับsubject",        cls: "badge-danger", step: 1, ic: "x",           tone: "danger", desc: "ไม่รับsubjectไว้พิจารณา" },
  case:          { label: "แปลงเป็นสำนวน",      cls: "badge-maroon", step: 2, ic: "layers",      tone: "maroon", desc: "แปลงเป็นสำนวนแล้ว รอมอบหมายผู้รับผิดชอบ" },
  assigned:      { label: "มอบหมายแล้ว",        cls: "badge-maroon", step: 3, ic: "user",        tone: "maroon", desc: "มอบหมายผู้รับผิดชอบแล้ว" },
  investigating: { label: "อยู่ระหว่างสอบสวน", cls: "badge-warn",   step: 4, ic: "search",      tone: "warn",   desc: "ผู้รับผิดชอบกำลังสอบสวน/ดำเนินการ" },
  reporting:     { label: "สรุป/รายงานผล",      cls: "badge-info",   step: 5, ic: "file",        tone: "info",   desc: "สรุปผลและจัดทำรายงานเสนอผู้บังคับบัญชา" },
  closed:        { label: "เสร็จสิ้น",           cls: "badge-ok",     step: 6, ic: "checkCircle", tone: "ok",     desc: "ดำเนินการเสร็จสิ้นแล้ว" },
};
const STEPS    = ["รับsubject","คัดกรอง","แปลงสำนวน","มอบหมาย","สอบสวน","รายงานผล","เสร็จสิ้น"];
const TRACKS   = {
  discipline: { label: "ด้านวินัย",  group: "กลุ่มงานวินัย",
    cats: ["งานร้องเรียน","งานวินัย","งานอุทธรณ์","งานร้องทุกข์"] },
  legal:      { label: "ด้านกฎหมาย", group: "กลุ่มงานกฎหมายและระเบียบ",
    cats: ["ระเบียบ/กฎหมาย/คำสั่ง","นิติกรรมสัญญา","คดีปกครอง/แพ่ง/อาญา","ความรับผิดทางละเมิด"] },
  general:    { label: "บริหารงานทั่วไป", group: "ฝ่ายบริหารงานทั่วไป",
    cats: ["งานธุรการทั่วไป"] },
};
const CHANNELS = ["เว็บไซต์ (ยืนยันตัวตน)","เว็บไซต์ (ไม่ประสงค์ออกนาม)","หนังสือราชการ","ศูนย์ดำรงธรรม","โทรศัพท์ / สายด่วน","ไปรษณีย์อิเล็กทรอนิกส์"];
const CLASS    = { public:{l:"ปกติ (ไม่ลับ)",c:"badge"}, secret:{l:"ลับ",c:"badge-warn"}, topsecret:{l:"ลับมาก",c:"badge-danger"}, classified:{l:"ลับที่สุด",c:"badge-danger"} };

/* ---------------- API client ---------------- */
const _base = (window.__APP_BASE__ || '').replace(/\/$/, '');
async function apiFetch(path, options = {}) {
  const url = _base + path;
  const isFormData = options.body instanceof FormData;
  const res = await fetch(url, {
    headers: isFormData ? (options.headers||{}) : { 'Content-Type': 'application/json', ...(options.headers||{}) },
    credentials: 'same-origin',
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    // เซสชันถูกระงับระยะไกล / บัญชีถูกปิด → แจ้งแล้วโหลดหน้าใหม่ (กลับสู่หน้าสาธารณะ)
    if (res.status === 401 && err.code === 'session_revoked' && !window.__SESSION_REVOKED__) {
      window.__SESSION_REVOKED__ = true;
      alert(err.error || 'เซสชันนี้ถูกระงับ — กรุณาเข้าสู่ระบบใหม่');
      window.location.reload();
    }
    const e = new Error(err.error || res.statusText);
    e.status = res.status; e.code = err.code;
    throw e;
  }
  return res.json();
}

/* อธิบาย user-agent แบบอ่านง่าย (ใช้ในรายการอุปกรณ์ที่เข้าสู่ระบบ) */
function describeUA(ua) {
  ua = ua || '';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android'
           : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'ไม่ทราบระบบ';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome'
           : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'เบราว์เซอร์';
  return br + ' · ' + os;
}

/* โหลดไลบรารีสร้าง QR (เฉพาะตอนตั้งค่า 2FA — secret ไม่ถูกส่งออกนอกเบราว์เซอร์) */
let _qrLibP = null;
function loadQrLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (!_qrLibP) _qrLibP = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/qrcode-generator@1.4.4/qrcode.js';
    s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
    s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.qrcode);
    s.onerror = () => { _qrLibP = null; no(new Error('โหลดตัวสร้าง QR ไม่สำเร็จ')); };
    document.head.appendChild(s);
  });
  return _qrLibP;
}

function avatarUrl(user) {
  if (!user?.avatar_path) return null;
  return _base + '/' + user.avatar_path;
}

const api = {
  getMe:              ()         => apiFetch('/api/auth.php'),
  getExecDashboard:   ()         => apiFetch('/api/exec_dashboard.php'),
  getCasesDrill:      (params)   => apiFetch('/api/cases.php?' + new URLSearchParams(params).toString()),
  login:       (u, p)     => apiFetch('/api/auth.php', { method:'POST', body: JSON.stringify({username:u,password:p}) }),
  logout:            ()        => apiFetch('/api/auth.php', { method:'DELETE' }),
  verify2fa:         (code)    => apiFetch('/api/auth.php?action=verify_2fa', { method:'POST', body: JSON.stringify({ code }) }),
  securityStatus:    (userId)  => apiFetch('/api/security.php?action=status' + (userId ? '&user_id=' + userId : '')),
  securityPost:      (action, data) => apiFetch('/api/security.php?action=' + action, { method:'POST', body: JSON.stringify(data || {}) }),
  impersonate:       (userId) => apiFetch('/api/impersonate.php', { method:'POST', body: JSON.stringify({ user_id: userId }) }),
  stopImpersonating: ()       => apiFetch('/api/impersonate.php', { method:'DELETE' }),
  getCirculars:       ()       => apiFetch('/api/circulars.php'),
  getCircular:        (id)     => apiFetch('/api/circulars.php?id=' + id),
  createCircular:     (data)   => apiFetch('/api/circulars.php', { method:'POST', body: JSON.stringify(data) }),
  deleteCircular:     (id)     => apiFetch('/api/circulars.php?id=' + id, { method:'DELETE' }),
  getNotifications:   (limit)  => apiFetch('/api/notifications.php?limit=' + (limit||50)),
  markNotifRead:      (id)     => apiFetch('/api/notifications.php?id=' + id, { method:'PATCH', body:'{}' }),
  markAllNotifsRead:  ()       => apiFetch('/api/notifications.php', { method:'PATCH', body: JSON.stringify({all:true}) }),
  updateProfile: (data)   => apiFetch('/api/auth.php', { method:'PATCH', body: JSON.stringify(data) }),
  uploadAvatar: (file, userId)=> { const fd = new FormData(); fd.append('avatar', file); return apiFetch('/api/avatar.php' + (userId ? '?user_id='+encodeURIComponent(userId) : ''), { method:'POST', body: fd }); },
  removeAvatar: (userId)  => apiFetch('/api/avatar.php' + (userId ? '?user_id='+encodeURIComponent(userId) : ''), { method:'DELETE' }),
  getCases:    (params={})=> apiFetch('/api/cases.php?' + new URLSearchParams(params).toString()),
  getAuditReport: ()      => apiFetch('/api/reports.php?action=audit'),
  getAuditLog: (params={}) => apiFetch('/api/audit_log.php?' + new URLSearchParams(params).toString()),
  getAuditLogMeta: ()     => apiFetch('/api/audit_log.php?meta=1'),
  switchRole:  (role)     => apiFetch('/api/auth.php?action=switch_role', { method:'POST', body: JSON.stringify({ role }) }),
  // ผู้ช่วย/ผู้ทำหน้าที่แทนหัวหน้าธุรการ
  getDelegate: ()         => apiFetch('/api/delegate.php'),
  setDelegate: (user_id)  => apiFetch('/api/delegate.php', { method:'POST', body: JSON.stringify({ user_id }) }),
  getCaseMemos:        (caseId) => apiFetch('/api/case_memos.php?case_id=' + encodeURIComponent(caseId)),
  previewGroupReceipt: (caseId) => apiFetch('/api/group_receipt.php?action=preview&case_id=' + encodeURIComponent(caseId)),
  issueGroupReceipt:   (data)   => apiFetch('/api/group_receipt.php', { method:'POST', body: JSON.stringify(data) }),
  getCase:     (id)       => apiFetch('/api/cases.php?id=' + encodeURIComponent(id)),
  createCase:  (data)     => apiFetch('/api/cases.php', { method:'POST', body: JSON.stringify(data) }),
  updateCase:  (id, data) => apiFetch('/api/cases.php?id=' + encodeURIComponent(id), { method:'PATCH', body: JSON.stringify(data) }),
  getOfficers: ()         => apiFetch('/api/officers.php'),
  getOfficersByGroup: (g) => apiFetch('/api/officers.php?group=' + encodeURIComponent(g)),
  getChannelTypes: ()     => apiFetch('/api/lookup.php?cat=channel_type'),
  getChannelItems: (type) => apiFetch('/api/lookup.php?cat=channel_item&sub_cat=' + encodeURIComponent(type)),
  addChannelType:  (name) => apiFetch('/api/lookup.php', { method:'POST', body: JSON.stringify({ category:'channel_type', name }) }),
  addChannelItem:  (name, subCat) => apiFetch('/api/lookup.php', { method:'POST', body: JSON.stringify({ category:'channel_item', name, sub_category: subCat }) }),
  uploadTmpFile:   (file) => { const fd = new FormData(); fd.append('file', file); return apiFetch('/api/upload_tmp.php', { method:'POST', body: fd }); },
  trackCase:      (id, email='') => apiFetch('/api/cases.php?id=' + encodeURIComponent(id) + (email ? '&email=' + encodeURIComponent(email) : '')),
  getPublicStats: ()             => apiFetch('/api/public_stats.php'),
  listTodos:      ()       => apiFetch('/api/todos.php'),
  createTodo:     (data)  => apiFetch('/api/todos.php', { method:'POST', body: JSON.stringify(data) }),
  patchTodo:   (id, data) => apiFetch('/api/todos.php?id=' + encodeURIComponent(id), { method:'PATCH', body: JSON.stringify(data) }),
  deleteTodo:     (id)    => apiFetch('/api/todos.php?id=' + encodeURIComponent(id), { method:'DELETE' }),
  getSlaSettings:  ()         => apiFetch('/api/sla.php'),
  saveSlaSettings: (data)     => apiFetch('/api/sla.php', { method:'POST', body: JSON.stringify(data) }),
  getSlaSteps:     ()         => apiFetch('/api/sla_steps.php'),
  getSlaStepsForGroup: (group) => apiFetch('/api/sla_steps.php?group=' + encodeURIComponent(group || '')),
  updateSlaStep:   (id, data) => apiFetch('/api/sla_steps.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  createEvent:      (data)       => apiFetch('/api/case_events.php', { method:'POST', body: JSON.stringify(data) }),
  updateEvent:      (id, data)   => apiFetch('/api/case_events.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  uploadEventFile:  (eventId, file) => { const fd = new FormData(); fd.append('event_id', eventId); fd.append('file', file); return apiFetch('/api/upload_event.php', { method:'POST', body: fd }); },
  uploadCaseFile:   (caseId, file, cls='public') => { const fd = new FormData(); fd.append('case_id', caseId); fd.append('cls', cls); fd.append('file', file); return apiFetch('/api/upload.php', { method:'POST', body: fd }); },
  caseReport:       (data)       => apiFetch('/api/case_report.php', { method:'POST', body: JSON.stringify(data) }),
  // ลงนามในไฟล์ (ทดลอง)
  getSignatures:    ()           => apiFetch('/api/signatures.php'),
  addSignature:     (data)       => apiFetch('/api/signatures.php', { method:'POST', body: JSON.stringify(data) }),
  updateSignature:  (id, data)   => apiFetch('/api/signatures.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  deleteSignature:  (id)         => apiFetch('/api/signatures.php?id=' + id, { method:'DELETE' }),
  signFile:         (formData)   => apiFetch('/api/file_sign.php', { method:'POST', body: formData }),
  // คำขอลงนามto กันหลายคน (ทดลอง — ระยะ 2)
  getSignQueueCount: ()          => apiFetch('/api/sign_requests.php?count=1'),
  getMySignRequests: ()          => apiFetch('/api/sign_requests.php?mine=1'),
  getCaseSignRequests: (caseId)  => apiFetch('/api/sign_requests.php?case=' + encodeURIComponent(caseId)),
  getSigners:        ()          => apiFetch('/api/sign_requests.php?signers=1'),
  createSignRequest: (data)      => apiFetch('/api/sign_requests.php', { method:'POST', body: JSON.stringify(data) }),
  cancelSignRequest: (id)        => apiFetch('/api/sign_requests.php?id=' + id, { method:'PATCH', body: JSON.stringify({ action:'cancel' }) }),
  rejectSignRequest: (id, note)  => apiFetch('/api/sign_requests.php?id=' + id, { method:'PATCH', body: JSON.stringify({ action:'reject', note }) }),
  // ลายเซ็นดิจิทัล PAdES (ทดลอง — ระยะ 3)
  getDsig:           ()          => apiFetch('/api/dsig.php'),
  dsigAction:        (data)      => apiFetch('/api/dsig.php', { method:'POST', body: JSON.stringify(data) }),
  dsigUpload:        (formData)  => apiFetch('/api/dsig.php', { method:'POST', body: formData }),
  getSendRecipients: ()          => apiFetch('/api/case_report.php?action=recipients'),
  getClerks:         ()          => apiFetch('/api/case_report.php?action=clerks'),
  getBackupLog:     ()           => apiFetch('/api/backup.php?action=log'),
  restoreBackup:    (file, overwrite) => { const fd = new FormData(); fd.append('file', file); fd.append('overwrite', overwrite ? '1' : '0'); return apiFetch('/api/restore.php', { method:'POST', body: fd }); },
  getTestDataInfo:  ()           => apiFetch('/api/admin_testdata.php?action=seq_info'),
  testDataAction:   (data)       => apiFetch('/api/admin_testdata.php', { method:'POST', body: JSON.stringify(data) }),
  getTestCases:     ()           => apiFetch('/api/admin_testdata.php?action=test_info'),
  purgeTestData:    ()           => apiFetch('/api/admin_testdata.php', { method:'POST', body: JSON.stringify({ action:'purge_test' }) }),
  getRoleLabels:     ()         => apiFetch('/api/role_labels.php'),
  saveRoleLabel:     (data)     => apiFetch('/api/role_labels.php', { method:'POST', body: JSON.stringify(data) }),
  getLookups:        (cat)      => apiFetch('/api/lookup.php?cat=' + encodeURIComponent(cat)),
  getLookupsSub:     (cat, sub) => apiFetch('/api/lookup.php?cat=' + encodeURIComponent(cat) + '&sub_cat=' + encodeURIComponent(sub)),
  createLookup:      (data)     => apiFetch('/api/lookup.php', { method:'POST', body: JSON.stringify(data) }),
  updateLookup:      (id, data) => apiFetch('/api/lookup.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  deleteLookup:      (id)       => apiFetch('/api/lookup.php?id=' + id, { method:'DELETE' }),
  getSettings:       ()         => apiFetch('/api/settings.php'),
  getNextCaseId:     ()         => apiFetch('/api/settings.php?next_case_id=1'),
  saveSettings:      (data)     => apiFetch('/api/settings.php', { method:'PATCH', body: JSON.stringify(data) }),
  getSchemaStatus:   ()         => apiFetch('/api/schema.php'),
  applySchema:       ()         => apiFetch('/api/schema.php?action=apply', { method:'POST' }),
  listAllOfficers:   ()         => apiFetch('/api/officers.php?all=1'),
  createOfficer:     (data)     => apiFetch('/api/officers.php', { method:'POST', body: JSON.stringify(data) }),
  updateOfficer:     (id, data) => apiFetch('/api/officers.php?id=' + encodeURIComponent(id), { method:'PATCH', body: JSON.stringify(data) }),
  deactivateOfficer: (id)       => apiFetch('/api/officers.php?id=' + encodeURIComponent(id), { method:'DELETE' }),
  // ปฏิทิน
  getCalendar:    (y,m,oid) => apiFetch(`/api/calendar.php?year=${y}&month=${m}${oid?'&officer_id='+encodeURIComponent(oid):''}`),
  syncSlaCal:     ()        => apiFetch('/api/calendar.php?action=sync_sla', { method:'POST' }),
  createCalEvent: (data)    => apiFetch('/api/calendar.php', { method:'POST', body: JSON.stringify(data) }),
  updateCalEvent: (id,data) => apiFetch('/api/calendar.php?id='+id, { method:'PATCH', body: JSON.stringify(data) }),
  deleteCalEvent: (id)      => apiFetch('/api/calendar.php?id='+id, { method:'DELETE' }),
  // งานย่อย (case tasks)
  getCaseTasks:      (caseId)   => apiFetch('/api/case-tasks.php?case_id=' + encodeURIComponent(caseId)),
  initCaseTasks:     (data)     => apiFetch('/api/case-tasks.php?action=init',    { method:'POST', body: JSON.stringify(data) }),
  updateCaseTask:    (id, data) => apiFetch('/api/case-tasks.php?id=' + id,       { method:'PATCH', body: JSON.stringify(data) }),
  completeTask:      (id, data) => apiFetch('/api/case-tasks.php?action=complete&id=' + id, { method:'POST', body: JSON.stringify(data) }),
  approveProposal:   (pid, data)=> apiFetch('/api/case-tasks.php?action=approve&proposal_id=' + pid, { method:'POST', body: JSON.stringify(data) }),
  // ข้อเสนอมอบหมายสำนวน (head_secretary → dir_legal)
  getAssignProposals: (caseId)  => apiFetch('/api/proposals.php' + (caseId ? '?case_id=' + encodeURIComponent(caseId) : '')),
  proposeAssign:      (data)    => apiFetch('/api/proposals.php', { method:'POST', body: JSON.stringify(data) }),
  approveAssign:      (id, data)=> apiFetch('/api/proposals.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  updateProposalNote: (caseId, note)=> apiFetch('/api/proposals.php', { method:'PATCH', body: JSON.stringify({ action:'update_note', case_id: caseId, review_note: note }) }),
  // กลุ่ม
  getGroups:         ()         => apiFetch('/api/groups.php'),
  getGroupMembers:   (id)       => apiFetch('/api/groups.php?id=' + id),
  createGroup:       (data)     => apiFetch('/api/groups.php', { method:'POST', body: JSON.stringify(data) }),
  updateGroup:       (id, data) => apiFetch('/api/groups.php?id=' + id, { method:'PATCH', body: JSON.stringify(data) }),
  deleteGroup:       (id)       => apiFetch('/api/groups.php?id=' + id, { method:'DELETE' }),
  addGroupMember:    (id, uid, role) => apiFetch('/api/groups.php?id=' + id + '&action=add_member', { method:'POST', body: JSON.stringify({user_id: uid, role: role||undefined}) }),
  removeGroupMember: (id, uid)      => apiFetch('/api/groups.php?id=' + id + '&action=remove_member&user_id=' + uid, { method:'DELETE' }),
  addGroupRole:      (id, role)     => apiFetch('/api/groups.php?id=' + id + '&action=add_role', { method:'POST', body: JSON.stringify({role}) }),
  removeGroupRole:   (id, role)     => apiFetch('/api/groups.php?id=' + id + '&action=remove_role&role=' + encodeURIComponent(role), { method:'DELETE' }),
  setMemberRole:     (id, uid, role) => apiFetch('/api/groups.php?id=' + id + '&action=set_member_role', { method:'PATCH', body: JSON.stringify({user_id: uid, role: role||null}) }),
};

// ตรวจสอบ base path ว่าถูกต้องหรือไม่ (debug เฉพาะ dev)
if (window.__APP_BASE__ === undefined) console.warn('[API] __APP_BASE__ ไม่ถูก inject — ตรวจสอบ index.php');

/* ---------------- Helpers ---------------- */
function officerById(officers, id) { return (officers||[]).find(o => o.id === id); }

/* ช่องทางที่รับsubject: web = ประชาชนแจ้งผ่านเว็บไซต์ (ระบบนี้ — api ตั้ง channel "เว็บไซต์ (...)") · doc = นำเข้าโดยเจ้าหน้าที่ */
function caseSource(c) { return /^เว็บไซต์/.test((c && c.channel) || '') ? 'web' : 'doc'; }
const CASE_SOURCE_OPTS = [["all","ทุกช่องทาง"],["web","แจ้งผ่านเว็บไซต์ (ระบบนี้)"],["doc","นำเข้าจากหนังสือ/ช่องทางอื่น"]];

function thDate(iso) {
  if (!iso || iso === "—") return "—";
  const m = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  const [y, mo, d] = iso.split("-").map(Number);
  return `${d} ${m[mo-1]} ${y + 543}`;
}

/* ---------------- ไอคอนสถานะ + คำอธิบาย (ชี้เมาส์ / โฟกัส / คลิก) ----------------
   ใช้ในตารางและรายการเพื่อประหยัดพื้นที่ — หน้ารายละเอียดใช้แบบข้อความเต็มด้วย prop full
   tone: info | warn | danger | maroon | ok | gold | neutral */
function IconTip({ ic, tone = "neutral", label, desc, className = "" }) {
  const ref = React.useRef(null);
  const [pos, setPos] = React.useState(null);     // ตำแหน่ง popover (fixed) — null = ซ่อน
  const [pinned, setPinned] = React.useState(false);
  const show = () => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const below = r.top < 90;                      // ใกล้ขอบบน → แสดงด้านล่าง
    setPos({ x: Math.min(Math.max(r.left + r.width / 2, 130), window.innerWidth - 130), y: below ? r.bottom + 8 : r.top - 8, below });
  };
  const hide = () => { if (!pinned) setPos(null); };
  React.useEffect(() => {
    if (!pinned) return;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) { setPinned(false); setPos(null); } };
    const gone = () => { setPinned(false); setPos(null); };
    document.addEventListener("mousedown", off); window.addEventListener("scroll", gone, true);
    return () => { document.removeEventListener("mousedown", off); window.removeEventListener("scroll", gone, true); };
  }, [pinned]);
  return (
    <span ref={ref} className={"itip itip-" + tone + (pos ? " on" : "") + (className ? " " + className : "")}
      tabIndex={0} role="img" aria-label={label + (desc ? " — " + desc : "")}
      onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={() => { setPinned(false); setPos(null); }}
      onClick={(e) => { e.stopPropagation(); if (pinned) { setPinned(false); setPos(null); } else { setPinned(true); show(); } }}
      onKeyDown={(e) => { if (e.key === "Escape") { setPinned(false); setPos(null); } }}>
      <Icon name={ic}/>
      {pos && ReactDOM.createPortal(
        <span className={"itip-pop" + (pos.below ? " below" : "")} role="tooltip" style={{ left: pos.x, top: pos.y }}>
          <b className={"itip-t itip-" + tone}><Icon name={ic}/> {label}</b>
          {desc && <span className="itip-d">{desc}</span>}
        </span>, document.body)}
    </span>
  );
}

/* ---------------- ข้อมูลเพิ่มเติมของหน้า: ไอคอน (i) to ท้ายคำอธิบายใต้ชื่อหน้า ----------------
   ชี้เมาส์ / โฟกัส = แสดงชั่วคราว · คลิก = ปักไว้ (คลิกที่อื่น / Esc / เลื่อนหน้า = ปิด)
   ใช้แทนกล่อง notice-info ใต้หัวหน้า เพื่อประหยัดพื้นที่ — PageHead รับผ่าน prop info */
function InfoTip({ children, label = "ข้อมูลเพิ่มเติม" }) {
  const ref = React.useRef(null);
  const [pos, setPos] = React.useState(null);
  const [pinned, setPinned] = React.useState(false);
  const show = () => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const w = Math.min(440, window.innerWidth - 24);
    setPos({ x: Math.min(Math.max(r.left - 14, 12), window.innerWidth - w - 12), y: r.bottom + 8, w });
  };
  const close = () => { setPinned(false); setPos(null); };
  React.useEffect(() => {
    if (!pinned) return;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest?.(".infotip-pop")) close(); };
    const key = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", key); window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", key); window.removeEventListener("scroll", close, true); };
  }, [pinned]);
  return (
    <span ref={ref} className={"infotip" + (pos ? " on" : "")} tabIndex={0} role="button" aria-label={label} aria-expanded={!!pos}
      onMouseEnter={show} onMouseLeave={() => { if (!pinned) setPos(null); }} onFocus={show} onBlur={() => { if (!pinned) setPos(null); }}
      onClick={(e) => { e.stopPropagation(); if (pinned) close(); else { setPinned(true); show(); } }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (pinned) close(); else { setPinned(true); show(); } } }}>
      <Icon name="info"/>
      {pos && ReactDOM.createPortal(
        <div className={"infotip-pop" + (pinned ? " pinned" : "")} role="tooltip" style={{ left: pos.x, top: pos.y, width: pos.w }}>{children}</div>,
        document.body)}
    </span>
  );
}

function StatusBadge({ s, full }) {
  const info = STATUS[s] || STATUS.received;
  if (full) return <span className={"badge " + info.cls}><span className="dot"></span>{info.label}</span>;
  return <IconTip ic={info.ic} tone={info.tone} label={"สถานะ: " + info.label} desc={info.desc}/>;
}
const SLA_META = {
  g: { l: "ตามกำหนด",     ic: "checkCircle", tone: "ok",     d: "ดำเนินการอยู่ภายในกำหนดเวลา" },
  a: { l: "ใกล้ครบกำหนด", ic: "clock",       tone: "warn",   d: "ใกล้ครบกำหนดเวลา ควรเร่งดำเนินการ" },
  r: { l: "เกินกำหนด",    ic: "alert",       tone: "danger", d: "เกินกำหนดเวลาแล้ว ต้องกำกับติดตาม" },
};
function SLAText({ s, label, full }) {
  const m = SLA_META[s];
  if (full || !m) return <span className={"sla sla-" + s}>{label || m?.l}</span>;
  return <IconTip ic={m.ic} tone={m.tone} label={"กำหนดเวลา: " + (label || m.l)} desc={m.d}/>;
}
const PRI_META = {
  "ด่วนที่สุด": { tone: "danger",  cls: "badge-danger", d: "ต้องดำเนินการทันที ก่อนsubjectอื่นทั้งหมด" },
  "ด่วนมาก":   { tone: "danger",  cls: "badge-danger", d: "ต้องดำเนินการโดยเร็วเป็นพิเศษ" },
  "ด่วน":      { tone: "warn",    cls: "badge-warn",   d: "ต้องดำเนินการเร็วกว่าปกติ" },
  "ปกติ":      { tone: "neutral", cls: "",             d: "ดำเนินการตามลำดับปกติ" },
};
function PriBadge({ p, full }) {
  const key = PRI_META[p] ? p : "ปกติ", m = PRI_META[key];
  if (full) return <span className={"badge " + m.cls}>{m.cls && <span className="dot"></span>}{key}</span>;
  return <IconTip ic="flag" tone={m.tone} label={"ชั้นความเร็ว: " + key} desc={m.d} className={"itip-pri-" + (key === "ด่วนที่สุด" ? 3 : key === "ด่วนมาก" ? 2 : key === "ด่วน" ? 1 : 0)}/>;
}
/** ชั้นความลับ — แสดงไอคอนเฉพาะsubjectที่มีชั้นความลับ (ปกติไม่แสดง) */
function ClassIcon({ c, full }) {
  const m = CLASS[c] || CLASS.public;
  if (full) return <span className={"badge " + m.c}>{m.l}</span>;
  if (!c || c === "public") return null;
  return <IconTip ic="lock" tone={m.c === "badge-warn" ? "warn" : "danger"} label={"ชั้นความลับ: " + m.l} desc="เข้าถึงได้เฉพาะผู้เกี่ยวข้อง"/>;
}

/* ---------------- Skeleton (โครงหน้าระหว่างโหลด) ----------------
   ใช้แทนตัวหมุนเมื่อโหลดทั้งหน้า/ทั้งส่วน — LoadingSpinner ใช้เฉพาะในปุ่ม/จุดเล็ก ๆ */
function Skel({ w = "100%", h = 12, r = 6, style }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }}></span>;
}
/** แถวรายการ (ตาราง/ลิสต์) */
function SkeletonRows({ rows = 5, avatar = false, pad = 16 }) {
  const ws = ["72%", "58%", "84%", "64%", "76%", "52%", "68%", "80%"];
  return (
    <div className="skel-wrap" aria-busy="true" aria-label="กำลังโหลด" style={{ padding: pad }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skel-row">
          {avatar && <Skel w={32} h={32} r={50}/>}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
            <Skel w={ws[i % ws.length]} h={12}/>
            <Skel w={ws[(i + 3) % ws.length].replace(/\d+/, n => Math.round(n * .55))} h={9}/>
          </div>
          <Skel w={64} h={22} r={11}/>
        </div>
      ))}
    </div>
  );
}
/** การ์ดข้อความหลายบรรทัด */
function SkeletonCard({ lines = 4, title = true }) {
  return (
    <div className="card card-pad skel-wrap" aria-busy="true" aria-label="กำลังโหลด">
      {title && <Skel w="38%" h={16} style={{ marginBottom: 16 }}/>}
      {Array.from({ length: lines }).map((_, i) => <Skel key={i} w={i === lines - 1 ? "60%" : "100%"} h={11} style={{ marginBottom: 10 }}/>)}
    </div>
  );
}
/** ทั้งหน้า: หัวsubject + การ์ดสถิติ (ถ้ามี) + ตาราง */
function PageSkeleton({ stats = true, rows = 6 }) {
  return (
    <div className="skel-wrap fade-in" aria-busy="true" aria-label="กำลังโหลดหน้า">
      <div style={{ marginBottom: 24 }}>
        <Skel w={280} h={24} r={8} style={{ maxWidth: "60%", marginBottom: 10 }}/>
        <Skel w={420} h={12} style={{ maxWidth: "80%" }}/>
      </div>
      {stats && (
        <div className="grid skel-stats" style={{ gridTemplateColumns: "repeat(4,minmax(0,1fr))", marginBottom: 22 }}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="card card-pad">
              <div className="between" style={{ marginBottom: 14 }}><Skel w="55%" h={11}/><Skel w={30} h={30} r={9}/></div>
              <Skel w="40%" h={26} r={7} style={{ marginBottom: 10 }}/>
              <Skel w="65%" h={10}/>
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <div className="card-h"><Skel w={180} h={14}/><Skel w={90} h={28} r={9}/></div>
        <SkeletonRows rows={rows}/>
      </div>
    </div>
  );
}

function LoadingSpinner() {
  return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",padding:48,gap:12,color:"var(--ink-3)"}}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="22" height="22"
           style={{animation:"spin 1s linear infinite",flexShrink:0}}>
        <path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>
      </svg>
      <span>กำลังโหลด…</span>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

/* ---------------- Role label helpers ---------------- */
/* ชื่อหน่วยงาน (Admin ตั้งได้ที่ "ตั้งค่าระบบ") */
/** ขนาดไฟล์อัปโหลดสูงสุด (ไบต์) ตามที่ Admin ตั้ง — ค่าเริ่มต้น 20 MB */
function maxUploadBytes() { return (window.__APP_SETTINGS__ && window.__APP_SETTINGS__.max_upload_bytes) || 20 * 1048576; }
function maxUploadLabel() {
  const b = maxUploadBytes();
  return b >= 1048576 ? (Math.round(b / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
}
function officeName() { return (window.__APP_SETTINGS__ && window.__APP_SETTINGS__.office_name) || 'สำนักนิติการ'; }

const DEFAULT_ROLE_LABELS = {
  officer:          'เจ้าหน้าที่นิติการ',
  clerk:            'ธุรการ',
  head_secretary:   'หัวหน้าธุรการ',
  dir_legal:        'ผอ.Legal Affairs Group',
  dir_legal2:       'ผอ.กลุ่มนิติกรรมสัญญาและคดี',
  dir_legal3:       'ผอ.กลุ่มวินัย อุทธรณ์ ร้องทุกข์',
  dir_admin:        'ผอ.' + officeName(),
  secretary:        'เลขาธิการ Vocational Education Commission',
  deputy_secretary: 'รองเลขาธิการ Vocational Education Commission',
  admin:            'ผู้ดูแลระบบ',
};
const ROLE_ORDER = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];
/* ผอ.กลุ่ม 3 บทบาท ระดับเดียวกัน ต่างกันที่กลุ่มงาน (กลุ่มที่ดูแลกำหนดจากหัวหน้ากลุ่ม) */
const DIR_LEGAL_ROLES = ['dir_legal','dir_legal2','dir_legal3'];
function isDirLegal(role) { return DIR_LEGAL_ROLES.includes(role); }
function roleLabel(role, rl) { if (!role) return 'ไม่กำหนดบทบาท'; return (rl && rl[role]) || DEFAULT_ROLE_LABELS[role] || role; }

Object.assign(window, {
  DIR_LEGAL_ROLES, isDirLegal,
  React, useState, useEffect, useRef, useMemo, useCallback, createContext, useContext,
  Icon, P, STATUS, STEPS, TRACKS, CHANNELS, CLASS,
  api, apiFetch, officerById, thDate, StatusBadge, SLAText, PriBadge, IconTip, InfoTip, Skel, SkeletonRows, SkeletonCard, PageSkeleton, ClassIcon, SLA_META, LoadingSpinner, avatarUrl,
  DEFAULT_ROLE_LABELS, ROLE_ORDER, roleLabel,
});
