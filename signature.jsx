/* ============================================================
   signature.jsx — Signing documents (PDFs/images) with a signature and accompanying instructions (experimental feature — optional in the workflow).
- SignatureManagerModal: Manage your signatures (draw or upload; up to 5 signatures).
- SignFileModal: Place a signature box (instructions + signature + name, position, and date) onto a document page and save it as a "signed version."
- orderSignedFiles: Arrange files so that the signed version appears immediately after the original.
Phase 2:
- SignRequestModal / CaseSignRequests / SignQueuePage: Request signatures from multiple parties in a specific sequence (api/sign_requests.php).
- Signature boxes include a QR code and a verification code (verify.php?c=...). The system remembers the last box position and places the next signature box below the previous signer's box.
Phase 3:
- PAdES Digital Signatures: The browser adds a signature placeholder (signAddSigPlaceholder), and the server applies a digital signature using a certificate. 
(api/_pades.php — the private key never leaves the server). Includes support for personal certificates (DsigPersonalCard) and a digital signature settings page (for administrators).
Original files remain unmodified; a new "signed version" is generated each time (api/file_sign.php).
Thai text within the signature box is rendered using the browser's canvas (ensuring correct placement of vowels and tone marks) and then embedded as an image.
   ============================================================ */

const SIGN_LIBS = {
  pdfjs:  { src: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
            sri: 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
            worker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js', global: 'pdfjsLib' },
  pdflib: { src: 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
            sri: 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI', global: 'PDFLib' },
  qr:     { src: 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
            sri: 'sha384-mZT2gIty7ZDdOGkxfP6joZcYdMW1Jvj9dRlfpTmaJAKKXTqzygtB22k7FLe+KZC1', global: 'qrcode' },
};
const SIGN_FONT = '"TH Sarabun New", "THSarabunNew", Sarabun, Tahoma, sans-serif';
const SIGN_INK  = '#1d3b8f';
const SIGN_TH_MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];

const _signLibLoading = {};
function signLoadLib(key) {
  const lib = SIGN_LIBS[key];
  if (window[lib.global]) return Promise.resolve(window[lib.global]);
  if (_signLibLoading[key]) return _signLibLoading[key];
  _signLibLoading[key] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = lib.src; s.integrity = lib.sri; s.crossOrigin = 'anonymous';
    s.onload = () => {
      const g = window[lib.global];
      if (!g) return rej(new Error('Failed to load library'));
      if (key === 'pdfjs') g.GlobalWorkerOptions.workerSrc = lib.worker;
      res(g);
    };
    s.onerror = () => { delete _signLibLoading[key]; rej(new Error(key === 'qr' ? 'Unable to load QR library — check your internet connection' : 'Unable to load the PDF management library — check your internet connection.')); };
    document.head.appendChild(s);
  });
  return _signLibLoading[key];
}

function signThaiDate(d = new Date()) {
  return `${d.getDate()} ${SIGN_TH_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}

/** ตัดบรรทัดภาษาไทยตามคำ (Intl.Segmenter) ให้กว้างไม่เกิน maxW */
function signWrap(ctx, text, maxW) {
  const out = [];
  const seg = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  for (const para of String(text || '').split(/\r?\n/)) {
    const words = seg ? Array.from(seg.segment(para), s => s.segment) : Array.from(para);
    let line = '';
    for (const w of words) {
      const test = line + w;
      if (line && ctx.measureText(test).width > maxW) {
        out.push(line.trimEnd());
        line = w.trimStart();
        while (ctx.measureText(line).width > maxW && line.length > 1) {   // Text exceeding the line length → wrap by character
          let i = line.length - 1;
          while (i > 1 && ctx.measureText(line.slice(0, i)).width > maxW) i--;
          out.push(line.slice(0, i)); line = line.slice(i);
        }
      } else line = test;
    }
    out.push(line.trimEnd());
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

function signLoadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Unable to load the image')); im.src = src; });
}

/* ── รหัสตรวจสอบ (QR) ── ไม่มีตัวที่สับสนง่าย (I L O 0 1) — ต้องตรงกับ /^[A-Z2-9]{16}$/ ฝั่งเซิร์ฟเวอร์ */
const SIGN_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function signNewVerifyCode() {
  const out = [];
  const buf = new Uint8Array(1);
  while (out.length < 16) {
    crypto.getRandomValues(buf);
    if (buf[0] < 248) out.push(SIGN_CODE_CHARS[buf[0] % 31]);   // 248 = 31×8 ตัดค่าที่ทำให้สุ่มไม่สม่ำเสมอ
  }
  return out.join('');
}
const signFmtCode = (c) => String(c || '').replace(/(.{4})(?=.)/g, '$1-');
const signVerifyUrl = (c) => location.origin + (window.__APP_BASE__ || '') + '/verify.php?c=' + c;

/** วาด QR (พื้นขาว + quiet zone) ขนาด size×size ที่ (x, y) — ต้องโหลด lib 'qr' ก่อน */
function signDrawQr(ctx, text, x, y, size) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), q = 2, cell = size / (n + q * 2);
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
    if (qr.isDark(r, c)) ctx.fillRect(x + (c + q) * cell, y + (r + q) * cell, Math.ceil(cell), Math.ceil(cell));
  ctx.restore();
}

/** ประกอบกล่องลงนามเป็น canvas พื้นโปร่งใส: ข้อสั่งการ → ลายเซ็น → (ชื่อ) → ตำแหน่ง → วันที่ → [QR ตรวจสอบ] */
function signComposeStamp({ sigImg, note, name, position, dateText, verify, scale = 2 }) {
  const W = 340 * scale, pad = 8 * scale, maxW = W - pad * 2;
  const noteFs = 19 * scale, metaFs = 18 * scale, lh = 1.12;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${noteFs}px ${SIGN_FONT}`;
  const noteLines = note ? signWrap(ctx, note, maxW).slice(0, 10) : [];
  const sigH = sigImg ? 74 * scale : 0;
  const sigW = sigImg ? Math.min(maxW, sigImg.width * (sigH / sigImg.height)) : 0;
  const sigHH = sigImg ? sigW * (sigImg.height / sigImg.width) : 0;
  const meta = [name ? `(${name})` : '', position || '', dateText || ''].filter(Boolean);
  const withQr = !!(verify && verify.code && window.qrcode);
  const qrS = 50 * scale, footFs = 13 * scale;
  const H = pad * 2 + noteLines.length * noteFs * lh + (noteLines.length ? 6 * scale : 0) + sigHH + meta.length * metaFs * lh
          + (withQr ? 6 * scale + qrS : 0);
  c.width = W; c.height = Math.ceil(H);
  ctx.fillStyle = SIGN_INK; ctx.textBaseline = 'top';
  let y = pad;
  ctx.font = `${noteFs}px ${SIGN_FONT}`; ctx.textAlign = 'left';
  for (const ln of noteLines) { ctx.fillText(ln, pad, y); y += noteFs * lh; }
  if (noteLines.length) y += 6 * scale;
  if (sigImg) { ctx.drawImage(sigImg, (W - sigW) / 2, y, sigW, sigHH); y += sigHH; }
  ctx.font = `${metaFs}px ${SIGN_FONT}`; ctx.textAlign = 'center';
  for (const ln of meta) { ctx.fillText(ln, W / 2, y); y += metaFs * lh; }
  if (withQr) {
    y += 6 * scale;
    const textW = 150 * scale, x0 = (W - qrS - 8 * scale - textW) / 2;
    signDrawQr(ctx, verify.url, x0, y, qrS);
    ctx.font = `${footFs}px ${SIGN_FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = '#444';
    const tx = x0 + qrS + 8 * scale;
    ctx.fillText('Scan to verify the document', tx, y + qrS / 2 - footFs * 1.15);
    ctx.font = `bold ${footFs}px ui-monospace, Consolas, monospace`;
    ctx.fillText(signFmtCode(verify.code), tx, y + qrS / 2 + footFs * 0.1);
  }
  return c;
}

/** ตัดขอบโปร่งใส/ขาวรอบลายเซ็น และ (ถ้าเลือก) ทำพื้นขาวให้โปร่งใส */
function signCleanCanvas(src, removeWhite) {
  const w = src.width, h = src.height;
  const ctx = src.getContext('2d');
  const d = ctx.getImageData(0, 0, w, h);
  const px = d.data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (removeWhite) {
      const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
      if (lum > 215) px[i + 3] = 0;
      else if (lum > 170) px[i + 3] = Math.min(px[i + 3], Math.round((215 - lum) / 45 * 255));
    }
    if (px[i + 3] > 12) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) return null;
  ctx.putImageData(d, 0, 0);
  const m = 6, cw = maxX - minX + 1 + m * 2, ch = maxY - minY + 1 + m * 2;
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  out.getContext('2d').drawImage(src, minX - m, minY - m, cw, ch, 0, 0, cw, ch);
  return out;
}

/** ไฟล์ต้นฉบับก่อน ตามด้วยฉบับลงนามของไฟล์นั้น (เรียงตามลำดับการลงนาม) */
function orderSignedFiles(files) {
  const list = files || [];
  const kids = {};
  list.forEach(f => { if (f.kind === 'signed' && f.parent) (kids[f.parent] = kids[f.parent] || []).push(f); });
  const out = [];
  list.forEach(f => {
    if (f.kind === 'signed' && f.parent && list.some(o => o.id === f.parent)) return;
    out.push({ f, child: false });
    (kids[f.id] || []).forEach(k => out.push({ f: k, child: true }));
  });
  return out;
}

function signCanSign(f) {
  return /\.(pdf|jpe?g|png|webp|gif|bmp)$/i.test(f.sn || f.n || '');
}

/** กล่องลงนามที่มีอยู่แล้วในไฟล์ (ไล่ย้อนฉบับที่นำมาลงนามจนถึงต้นฉบับ) → [{page, box:[x,y,w,h]}] เก่า→ใหม่ */
function signPriorFromFiles(files, file) {
  const byId = {};
  (files || []).forEach(f => { byId[String(f.id)] = f; });
  const out = [];
  for (let f = file, i = 0; f && f.kind === 'signed' && i < 30; f = byId[String(f.src)], i++) {
    try {
      const m = typeof f.stamp_meta === 'string' ? JSON.parse(f.stamp_meta) : f.stamp_meta;
      if (m && Array.isArray(m.box) && m.box.length >= 4) out.push({ page: m.page, box: m.box.map(Number) });
    } catch {}
  }
  return out.reverse();
}

/** ตำแหน่งกล่องล่าสุดที่ผู้ใช้วาง (จำในเครื่อง) */
function signLastBox() {
  try {
    const b = JSON.parse(localStorage.getItem('cgts_sign_box') || 'null');
    if (b && [b.x, b.y, b.w].every(v => typeof v === 'number' && v >= 0 && v <= 1) && b.w >= 0.16) return { x: b.x, y: b.y, w: b.w };
  } catch {}
  return { x: 0.56, y: 0.66, w: 0.36 };
}

/** วางกล่องใหม่ไม่ให้ทับกล่องเดิมในหน้า: ใต้กล่องล่าสุด → ซ้ายของกล่องล่าสุด → เหนือกล่องล่าสุด */
function signPlaceAfter(prev, w, h) {
  const [px, py, pw, ph] = prev;
  const gap = 0.012;
  const x = Math.min(Math.max(0, px + pw - w), 1 - w);
  if (py + ph + gap + h <= 1) return { x, y: py + ph + gap, w };
  if (px - gap - w >= 0) return { x: px - gap - w, y: Math.min(py, Math.max(0, 1 - h)), w };
  if (py - gap - h >= 0) return { x, y: py - gap - h, w };
  return null;
}

/* ─────────────── ลายเซ็นดิจิทัล PAdES (ระยะ 3) ─────────────── */
const SIGN_PH_HEX = 32768;   // ต้องตรงกับ PADES_PLACEHOLDER_HEX ใน api/_pades.php

/** field/widget ลายเซ็นดิจิทัลที่ลงนามแล้ว (FT /Sig และมี /V) — ดูถึง Parent */
function signIsSignedSigField(PDFLib, dict) {
  const { PDFName, PDFDict } = PDFLib;
  let ft = false, v = false;
  for (let d = dict, i = 0; d instanceof PDFDict && i < 6; i++) {
    if (d.get(PDFName.of('FT')) === PDFName.of('Sig')) ft = true;
    if (d.get(PDFName.of('V'))) v = true;
    d = d.lookup(PDFName.of('Parent'));
  }
  return ft && v;
}

/** นำลายเซ็นดิจิทัลเดิมออก — ฉบับใหม่ถูกบันทึกทั้งไฟล์ ลายเซ็นเดิมจะใช้ไม่ได้อยู่แล้ว (ฉบับเดิมยังตรวจสอบได้ในระบบ) */
function signStripSigFields(pdf, PDFLib) {
  const { PDFName, PDFDict, PDFArray } = PDFLib;
  let removed = 0;
  const af = pdf.catalog.lookup(PDFName.of('AcroForm'));
  if (af instanceof PDFDict) {
    const fields = af.lookup(PDFName.of('Fields'));
    if (fields instanceof PDFArray)
      for (let i = fields.size() - 1; i >= 0; i--) if (signIsSignedSigField(PDFLib, fields.lookup(i))) { fields.remove(i); removed++; }
  }
  for (const pg of pdf.getPages()) {
    const annots = pg.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i--) if (signIsSignedSigField(PDFLib, annots.lookup(i))) annots.remove(i);
  }
  if (removed) {
    pdf.catalog.delete(PDFName.of('Perms'));
    if (af instanceof PDFDict) af.delete(PDFName.of('SigFlags'));
  }
  return removed;
}

/** เพิ่ม signature field (มองไม่เห็น — ภาพลงนามอยู่ในเนื้อหน้าแล้ว) พร้อมช่อง ByteRange/Contents สำรองให้เซิร์ฟเวอร์เติม */
function signAddSigPlaceholder(pdf, PDFLib, pageIndex, { name, reason }) {
  const { PDFName, PDFNumber, PDFHexString, PDFString, PDFArray, PDFDict } = PDFLib;
  const ctx = pdf.context;
  const byteRange = PDFArray.withContext(ctx);
  byteRange.push(PDFNumber.of(0));
  for (let i = 0; i < 3; i++) byteRange.push(PDFName.of('**********'));
  const sig = ctx.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'ETSI.CAdES.detached', ByteRange: byteRange,
                        Contents: PDFHexString.of('0'.repeat(SIGN_PH_HEX)), M: PDFString.fromDate(new Date()) });
  if (name) sig.set(PDFName.of('Name'), PDFHexString.fromText(name));
  if (reason) sig.set(PDFName.of('Reason'), PDFHexString.fromText(reason));
  const sigRef = ctx.register(sig);
  const page = pdf.getPage(pageIndex);
  const wRef = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', Rect: [0, 0, 0, 0], V: sigRef,
                                      T: PDFHexString.fromText('ลายเซ็นดิจิทัล ' + Date.now()), F: 132, P: page.ref }));
  page.node.addAnnot(wRef);
  let af = pdf.catalog.lookup(PDFName.of('AcroForm'));
  if (!(af instanceof PDFDict)) { af = ctx.obj({}); pdf.catalog.set(PDFName.of('AcroForm'), ctx.register(af)); }
  let fields = af.lookup(PDFName.of('Fields'));
  if (!(fields instanceof PDFArray)) { fields = PDFArray.withContext(ctx); af.set(PDFName.of('Fields'), fields); }
  fields.push(wRef);
  af.set(PDFName.of('SigFlags'), PDFNumber.of(3));
}

const signDateOnly = (v) => v ? thDate(String(v).slice(0, 10)) : '-';

/** สรุปใบรับรอง 1 ใบ */
function DsigCertSummary({ info, label }) {
  if (!info) return null;
  return (
    <div style={{border:'1px solid var(--line)',borderRadius:10,padding:'10px 12px',display:'flex',gap:10,alignItems:'flex-start'}}>
      <Icon name="shieldCheck" style={{width:20,height:20,color: info.expired ? 'var(--danger)' : 'var(--ok)',flexShrink:0,marginTop:2}}/>
      <div style={{minWidth:0,flex:1}}>
        <div style={{fontWeight:600}}>{label ? label + ': ' : ''}{info.subject_cn || '-'}</div>
        <div className="tiny muted" style={{wordBreak:'break-all'}}>{info.subject}</div>
        <div className="tiny muted">ออกโดย {info.issuer_cn || '-'} · ใช้ได้ {signDateOnly(info.valid_from)} – {signDateOnly(info.valid_to)} · Serial {info.serial}</div>
        <div className="vcenter" style={{gap:6,marginTop:4,flexWrap:'wrap'}}>
          {info.expired && <span className="badge badge-danger" style={{fontSize:11}}>หมดอายุแล้ว</span>}
          {info.self_signed && <span className="badge badge-warn" style={{fontSize:11}} title="Not issued by a Certificate Authority (CA) — the PDF reader will indicate that the signer is unrecognized.">Test Certificate (self-signed)</span>}
        </div>
      </div>
    </div>
  );
}

/** ใบรับรองดิจิทัลของฉัน (.p12 / .pfx) — แสดงในหน้าต่าง "ลายเซ็นของฉัน" */
function DsigPersonalCard() {
  const [st, setSt] = useState(null);
  const [mode, setMode] = useState('');          // upload | test | delete
  const [certPass, setCertPass] = useState('');
  const [certPass2, setCertPass2] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { api.getDsig().then(setSt).catch(e => setErr(e.message)); }, []);
  const reset = () => { setMode(''); setCertPass(''); setCertPass2(''); setPassword(''); setErr(''); };
  const run = async (fn) => {
    setBusy(true); setErr('');
    try { setSt(await fn()); reset(); } catch (e) { setErr(e.message || 'Unsuccessful'); }
    setBusy(false);
  };
  const submit = () => {
    if (!password) { setErr('Please enter your password to log in.'); return; }
    if (mode === 'upload') {
      const f = fileRef.current?.files?.[0];
      if (!f) { setErr('Please select a .p12 or .pfx file.'); return; }
      const fd = new FormData();
      fd.append('action', 'personal_upload'); fd.append('file', f); fd.append('cert_password', certPass); fd.append('password', password);
      run(() => api.dsigUpload(fd));
    } else if (mode === 'test') {
      if (certPass.length < 6) { setErr('The certificate password must be at least 6 characters long.'); return; }
      if (certPass !== certPass2) { setErr('The certificate password does not match.'); return; }
      run(() => api.dsigAction({ action: 'personal_test', cert_password: certPass, password }));
    } else if (mode === 'delete') {
      run(() => api.dsigAction({ action: 'personal_delete', password }));
    }
  };
  if (st && st.ready === false) return null;
  return (
    <div style={{display:'flex',flexDirection:'column',gap:10}}>
      <div className="vcenter between" style={{gap:8,flexWrap:'wrap'}}>
        <b className="sm">My Digital Certificate (PAdES)</b>
        {st && !mode && <div className="vcenter" style={{gap:6}}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setMode('upload')}>{st.personal ? 'Change certificate' : 'Add certificate (.p12/.pfx)'}</button>
          {!st.personal && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setMode('test')}>Create a test certificate</button>}
          {st.personal && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setMode('delete')}>delete</button>}
        </div>}
      </div>
      <div className="tiny muted">Used for applying digital signatures to PDF files (verifiable in Adobe Acrobat Reader). The certificate file is stored in an encrypted format; it does not save the file password, so you will need to enter it each time you sign.</div>
      {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
      {!st ? <Skel h={50}/> : st.personal ? <DsigCertSummary info={st.personal}/> : !mode && <div className="sm muted">No certificate yet</div>}
      {mode && (
        <div style={{border:'1px dashed var(--line)',borderRadius:10,padding:12,display:'flex',flexDirection:'column',gap:8}}>
          {mode === 'upload' && <>
            <input ref={fileRef} type="file" accept=".p12,.pfx,application/x-pkcs12"/>
            <input className="input" type="password" placeholder="passwordของไฟล์ใบรับรอง" value={certPass} onChange={e=>setCertPass(e.target.value)} autoComplete="off"/>
            <span className="hint">ใบรับรองจากผู้ให้บริการออกใบรับรอง (CA) — ไฟล์ที่ export ด้วยการเข้ารหัสแบบเก่า (RC2/3DES) ต้อง export ใหม่ด้วย AES-256</span>
          </>}
          {mode === 'test' && <>
            <div className="notice notice-warn"><Icon name="alert"/><div className="sm">ใบรับรองทดสอบแบบ self-signed ใช้ศึกษาแนวทางเท่านั้น — โปรแกรมอ่าน PDF จะแสดงว่า "ไม่รู้จักผู้ลงนาม" และไม่ใช่ลายมือชื่ออิเล็กทรอนิกส์ที่เชื่อถือได้</div></div>
            <input className="input" type="password" placeholder="ตั้งpasswordของใบรับรอง (อย่างน้อย 6 ตัว)" value={certPass} onChange={e=>setCertPass(e.target.value)} autoComplete="new-password"/>
            <input className="input" type="password" placeholder="ยืนยันpasswordของใบรับรอง" value={certPass2} onChange={e=>setCertPass2(e.target.value)} autoComplete="new-password"/>
          </>}
          {mode === 'delete' && <div className="sm">ลบใบรับรองดิจิทัลของท่านออกจากระบบ (ไฟล์ที่ลงนามไปแล้วไม่ได้รับผลกระทบ)</div>}
          <input className="input" type="password" placeholder="passwordเข้าระบบ (ยืนยันตัวตน)" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"
            onKeyDown={e=>{ if (e.key === 'Enter') submit(); }}/>
          <div className="vcenter" style={{gap:6,justifyContent:'flex-end'}}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={reset} disabled={busy}>ยกเลิก</button>
            <button type="button" className={'btn btn-sm ' + (mode === 'delete' ? 'btn-danger' : 'btn-primary')} onClick={submit} disabled={busy}>
              {busy ? <LoadingSpinner/> : mode === 'upload' ? 'บันทึกใบรับรอง' : mode === 'test' ? 'สร้างใบรับรองทดสอบ' : 'ลบใบรับรอง'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** ตั้งค่าระบบ → ลายเซ็นดิจิทัล (admin): ตราประทับดิจิทัลของหน่วยงาน + TSA */
/* คำอธิบายหน้า ตั้งค่าระบบ → ลายเซ็นดิจิทัล (แสดงเป็น (i) ในหัวหน้า) */
const DSIG_SETTINGS_INFO = <>
        <b>ลายเซ็นดิจิทัล PAdES (ทดลอง)</b> — เมื่อลงนามในไฟล์ PDF ผู้ลงนามเลือกเพิ่มลายเซ็นดิจิทัลได้ ระบบลงนามที่เซิร์ฟเวอร์ (กุญแจส่วนตัวไม่ออกจากเซิร์ฟเวอร์)
        ด้วย <b>ใบรับรองส่วนตัว</b> ของผู้ลงนาม (เพิ่มได้ที่ "ลายเซ็นของฉัน") หรือ <b>ตราประทับดิจิทัลของหน่วยงาน</b> ด้านล่าง
        · ตรวจสอบได้ใน Adobe Acrobat Reader · ความน่าเชื่อถือตาม พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ มาตรา 26 ขึ้นกับใบรับรองที่ออกโดยผู้ให้บริการออกใบรับรอง (CA)</>;

function DigitalSignSettingsPage() {
  const [st, setSt] = useState(null);
  const [tsa, setTsa] = useState('');
  const [scope, setScope] = useState('exec');
  const [orgMode, setOrgMode] = useState('');   // upload | test
  const [certPass, setCertPass] = useState('');
  const [orgName, setOrgName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const apply = (d) => { setSt(d); setTsa(d.admin?.tsa_url || ''); setScope(d.admin?.org_scope || 'exec'); };
  useEffect(() => { api.getDsig().then(apply).catch(e => setErr(e.message)); }, []);
  const run = async (fn, okMsg) => {
    setBusy(true); setErr(''); setMsg('');
    try { const r = await fn(); if (r && r.admin) apply(r); setMsg(okMsg || 'บันทึกแล้ว'); setOrgMode(''); setCertPass(''); return r; }
    catch (e) { setErr(e.message || 'ไม่สำเร็จ'); }
    finally { setBusy(false); }
  };
  const uploadOrg = () => {
    const f = fileRef.current?.files?.[0];
    if (!f) { setErr('กรุณาเลือกไฟล์ .p12 หรือ .pfx'); return; }
    const fd = new FormData();
    fd.append('action', 'org_upload'); fd.append('file', f); fd.append('cert_password', certPass);
    run(() => api.dsigUpload(fd), 'บันทึกตราประทับดิจิทัลของหน่วยงานแล้ว');
  };
  const testTsa = async () => {
    setBusy(true); setErr(''); setMsg('');
    try { const r = await api.dsigAction({ action: 'tsa_test', tsa_url: tsa.trim() }); setMsg('TSA ตอบกลับสำเร็จ — เวลา ' + (r.tsa_time || '-')); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  if (!st) return <SkeletonCard lines={5}/>;
  if (st.ready === false) return <div className="notice notice-info"><Icon name="info"/><div>ระบบกำลังปรับโครงสร้างฐานข้อมูล — โหลดหน้าใหม่อีกครั้ง</div></div>;
  const org = st.admin?.org;
  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>
      {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
      {msg && <div className="notice notice-ok"><Icon name="check"/><div>{msg}</div></div>}

      <div className="card card-pad" style={{display:'flex',flexDirection:'column',gap:12}}>
        <h3 style={{fontSize:15,margin:0}}>ตราประทับดิจิทัลของหน่วยงาน (e-Seal)</h3>
        {org ? <DsigCertSummary info={org}/> : <div className="sm muted">ยังไม่ได้ตั้งค่า</div>}
        <div className="field">
          <label>ผู้ที่ใช้ตราประทับของหน่วยงานได้</label>
          <select className="input" value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="exec">ผู้บริหารและผู้ดูแลระบบ (ผอ.กลุ่ม, ผอ.สำนัก, รองเลขาธิการ, เลขาธิการ, admin)</option>
            <option value="all">ผู้ลงนามทุกบทบาท</option>
          </select>
        </div>
        {!orgMode ? (
          <div className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
            <button type="button" className="btn btn-outline btn-sm" onClick={()=>setOrgMode('upload')} disabled={busy}>{org ? 'เปลี่ยนใบรับรอง (.p12/.pfx)' : 'อัปโหลดใบรับรอง (.p12/.pfx)'}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setOrgMode('test')} disabled={busy}>สร้างตราประทับทดสอบ (self-signed)</button>
            {org && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={()=>{ if (confirm('ลบตราประทับดิจิทัลของหน่วยงาน?')) run(() => api.dsigAction({ action: 'org_delete' }), 'ลบแล้ว'); }}>ลบ</button>}
          </div>
        ) : (
          <div style={{border:'1px dashed var(--line)',borderRadius:10,padding:12,display:'flex',flexDirection:'column',gap:8}}>
            {orgMode === 'upload' ? <>
              <input ref={fileRef} type="file" accept=".p12,.pfx,application/x-pkcs12"/>
              <input className="input" type="password" placeholder="passwordของไฟล์ใบรับรอง" value={certPass} onChange={e=>setCertPass(e.target.value)} autoComplete="off"/>
              <span className="hint">ระบบเก็บทั้งไฟล์และpasswordแบบเข้ารหัส เพื่อให้ลงนามในนามหน่วยงานได้โดยไม่ต้องกรอกpasswordทุกครั้ง</span>
            </> : <>
              <div className="notice notice-warn"><Icon name="alert"/><div className="sm">ใบรับรองทดสอบใช้ศึกษาแนวทางเท่านั้น — ใช้งานจริงควรขอใบรับรองจากผู้ให้บริการออกใบรับรอง (CA)</div></div>
              <input className="input" placeholder="ชื่อบนใบรับรอง เช่น สำนักนิติการ (ตราประทับทดสอบ)" value={orgName} onChange={e=>setOrgName(e.target.value)} maxLength={60}/>
            </>}
            <div className="vcenter" style={{gap:6,justifyContent:'flex-end'}}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{ setOrgMode(''); setCertPass(''); }} disabled={busy}>ยกเลิก</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy}
                onClick={()=> orgMode === 'upload' ? uploadOrg() : run(() => api.dsigAction({ action: 'org_test', name: orgName.trim() }), 'สร้างตราประทับทดสอบแล้ว')}>
                {busy ? <LoadingSpinner/> : orgMode === 'upload' ? 'บันทึกใบรับรอง' : 'สร้างตราประทับทดสอบ'}</button>
            </div>
          </div>
        )}
      </div>

      <div className="card card-pad" style={{display:'flex',flexDirection:'column',gap:12}}>
        <h3 style={{fontSize:15,margin:0}}>เวลาประทับ (Timestamp — RFC 3161)</h3>
        <div className="field">
          <label>URL ของผู้ให้บริการประทับเวลา (TSA)</label>
          <input className="input" value={tsa} onChange={e=>setTsa(e.target.value)} placeholder="เช่น http://timestamp.digicert.com — เว้นว่าง = ไม่ประทับเวลา (PAdES B-B)"/>
          <span className="hint">มี TSA = ลายเซ็นระดับ PAdES B-T (เวลาลงนามรับรองโดยบุคคลที่สาม) · เซิร์ฟเวอร์ต้องออกอินเทอร์เน็ตได้</span>
        </div>
        <div className="vcenter" style={{gap:8,justifyContent:'flex-end'}}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={testTsa} disabled={busy || !tsa.trim()}>ทดสอบ TSA</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy}
            onClick={()=>run(() => api.dsigAction({ action: 'settings', tsa_url: tsa.trim(), org_scope: scope }))}>บันทึกการตั้งค่า</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── ลายเซ็นของฉัน ───────────────────────── */
function SignaturePad({ onSave, busy }) {
  const ref = useRef(null);
  const drawing = useRef(null);
  const [ink, setInk] = useState('#111111');
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const c = ref.current;
    c.width = 1040; c.height = 400;
  }, []);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [(e.clientX - r.left) * ref.current.width / r.width, (e.clientY - r.top) * ref.current.height / r.height]; };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); drawing.current = pos(e); };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = ref.current.getContext('2d');
    const p = pos(e);
    ctx.strokeStyle = ink; ctx.lineWidth = 5 + (e.pressure && e.pressure !== 0.5 ? e.pressure * 4 : 1); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...drawing.current); ctx.lineTo(...p); ctx.stroke();
    drawing.current = p; setDirty(true);
  };
  const up = () => { drawing.current = null; };
  const clear = () => { ref.current.getContext('2d').clearRect(0, 0, ref.current.width, ref.current.height); setDirty(false); };
  const save = () => {
    const copy = document.createElement('canvas'); copy.width = ref.current.width; copy.height = ref.current.height;
    copy.getContext('2d').drawImage(ref.current, 0, 0);
    const out = signCleanCanvas(copy, false);
    if (!out) return;
    onSave(out.toDataURL('image/png'), clear);
  };
  return (
    <div>
      <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
        style={{width:'100%',aspectRatio:'1040/400',background:'#fff',border:'1px dashed var(--line-2, #bbb)',borderRadius:8,touchAction:'none',cursor:'crosshair'}}/>
      <div className="vcenter between" style={{marginTop:8,gap:8,flexWrap:'wrap'}}>
        <div className="vcenter" style={{gap:6}}>
          <span className="sm muted">สีหมึก</span>
          {['#111111', SIGN_INK].map(c => (
            <button key={c} type="button" onClick={()=>setInk(c)} title={c === SIGN_INK ? 'น้ำเงิน' : 'ดำ'}
              style={{width:22,height:22,borderRadius:'50%',background:c,border: ink===c ? '3px solid var(--accent)' : '2px solid var(--line)',cursor:'pointer'}}/>
          ))}
        </div>
        <div className="vcenter" style={{gap:6}}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clear} disabled={!dirty || busy}>ล้าง</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!dirty || busy}>บันทึกลายเซ็น</button>
        </div>
      </div>
    </div>
  );
}

function SignatureManagerModal({ onClose }) {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('draw');
  const [label, setLabel] = useState('');
  const [removeWhite, setRemoveWhite] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { api.getSignatures().then(setData).catch(e => setErr(e.message)); }, []);
  const items = data?.items || [];
  const max = data?.max || 5;
  const full = items.length >= max;

  const run = async (fn) => { setBusy(true); setErr(''); try { const r = await fn(); if (r?.items) setData(d => ({ ...(d || {}), items: r.items })); return r; } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const add = (dataUrl, after) => run(async () => { const r = await api.addSignature({ label: label.trim(), image: dataUrl }); setLabel(''); after && after(); return r; });
  const pickFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { setErr('รองรับไฟล์ PNG, JPG หรือ WEBP'); return; }
    if (f.size > 5 * 1024 * 1024) { setErr('ไฟล์ใหญ่เกิน 5 MB'); return; }
    const url = URL.createObjectURL(f);
    try {
      const im = await signLoadImage(url);
      const k = Math.min(1, 1600 / im.width, 800 / im.height);
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const out = signCleanCanvas(c, removeWhite);
      if (!out) { setErr('ไม่พบลายเส้นในภาพ'); return; }
      await add(out.toDataURL('image/png'));
    } finally { URL.revokeObjectURL(url); }
  };

  return ReactDOM.createPortal(
    <div className="overlay" style={{zIndex:400}} onMouseDown={e=>{ if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal" style={{maxWidth:620}}>
        <div className="modal-h">
          <h3 style={{margin:0,fontSize:17}}>ลายเซ็นของฉัน <span className="badge" style={{fontSize:11,marginLeft:6}}>ทดลอง</span></h3>
          <button className="icon-btn" onClick={onClose} disabled={busy}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          <div className="notice notice-info"><Icon name="shieldCheck"/><div className="sm">เก็บได้สูงสุด {max} ลายเซ็น · เข้ารหัสก่อนบันทึก · ใช้ได้เฉพาะเจ้าของบัญชี และต้องยืนยันpasswordทุกครั้งที่ลงนาม</div></div>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          {!data ? <SkeletonRows rows={2}/> : <>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(170px,1fr))',gap:10}}>
              {items.map(s => (
                <div key={s.id} style={{border:'1px solid ' + (s.is_default ? 'var(--accent)' : 'var(--line)'),borderRadius:10,padding:8,background:'var(--surface-2)'}}>
                  <div style={{background:'#fff',borderRadius:6,height:70,display:'grid',placeItems:'center',overflow:'hidden'}}>
                    {s.image && <img src={s.image} alt={s.label} style={{maxWidth:'100%',maxHeight:64}}/>}
                  </div>
                  <input className="input" defaultValue={s.label} maxLength={100} style={{marginTop:6,padding:'4px 8px',fontSize:13}}
                    onBlur={e=>{ const v = e.target.value.trim(); if (v && v !== s.label) run(() => api.updateSignature(s.id, { label: v })); }}/>
                  <div className="vcenter between" style={{marginTop:6}}>
                    {s.is_default
                      ? <span className="tiny" style={{color:'var(--accent)',fontWeight:600}}>★ ค่าเริ่มต้น</span>
                      : <button type="button" className="btn btn-ghost btn-sm" style={{padding:'3px 8px'}} disabled={busy} onClick={()=>run(() => api.updateSignature(s.id, { is_default: true }))}>☆ ตั้งเป็นค่าเริ่มต้น</button>}
                    <button type="button" className="icon-btn" style={{width:28,height:28}} title="ลบลายเซ็น" disabled={busy}
                      onClick={()=>{ if (confirm('ลบลายเซ็น "' + s.label + '"?')) run(() => api.deleteSignature(s.id)); }}>
                      <Icon name="x" style={{width:14,height:14}}/></button>
                  </div>
                </div>
              ))}
              {items.length === 0 && <div className="muted sm">ยังไม่มีลายเซ็น — เพิ่มลายเซ็นด้านล่าง</div>}
            </div>
            <hr className="hr" style={{margin:'2px 0'}}/>
            {full ? <div className="muted sm">บันทึกครบ {max} ลายเซ็นแล้ว — ลบลายเซ็นเดิมก่อนเพิ่มใหม่</div> : <>
              <div className="vcenter between" style={{gap:8,flexWrap:'wrap'}}>
                <b className="sm">เพิ่มลายเซ็น ({items.length}/{max})</b>
                <div className="seg seg-sm">
                  <button type="button" className={mode==='draw'?'active':''} onClick={()=>setMode('draw')}>วาดลายเซ็น</button>
                  <button type="button" className={mode==='upload'?'active':''} onClick={()=>setMode('upload')}>อัปโหลดภาพ</button>
                </div>
              </div>
              <input className="input" placeholder={'ชื่อลายเซ็น เช่น ลายเซ็นเต็ม / ลายเซ็นย่อ (ไม่บังคับ)'} value={label} onChange={e=>setLabel(e.target.value)} maxLength={100}/>
              {mode === 'draw'
                ? <SignaturePad busy={busy} onSave={add}/>
                : <div style={{display:'flex',flexDirection:'column',gap:8}}>
                    <label className="vcenter sm" style={{gap:6}}><input type="checkbox" checked={removeWhite} onChange={e=>setRemoveWhite(e.target.checked)}/> ทำพื้นหลังสีขาวให้โปร่งใส (ภาพสแกน/ถ่ายจากกระดาษ)</label>
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" style={{display:'none'}} onChange={pickFile}/>
                    <button type="button" className="btn btn-outline" onClick={()=>fileRef.current?.click()} disabled={busy}>
                      <Icon name="paperclip" style={{width:15,height:15}}/> เลือกภาพลายเซ็น (PNG / JPG / WEBP)</button>
                    <span className="hint">แนะนำ: เซ็นด้วยปากกาหมึกเข้มบนกระดาษขาว แล้วถ่ายภาพให้ชัด</span>
                  </div>}
            </>}
            <hr className="hr" style={{margin:'2px 0'}}/>
            <DsigPersonalCard/>
          </>}
        </div>
        <div className="modal-f"><button className="btn btn-primary" onClick={onClose} disabled={busy}>เสร็จสิ้น</button></div>
      </div>
    </div>, document.body);
}

/* ───────────────────────── ลงนามในไฟล์ ───────────────────────── */
function SignFileModal({ file, currentUser, onClose, onDone, prior = [], requestStep = null }) {
  const base = window.__APP_BASE__ || '';
  const url = base + '/api/file.php?case=' + encodeURIComponent(file.sn) + '&inline=1';
  const isPdf = /\.pdf$/i.test(file.sn || file.n || '');
  const [sigs, setSigs] = useState(null);
  const [sigId, setSigId] = useState(null);
  const [showMgr, setShowMgr] = useState(false);
  const [note, setNote] = useState('');
  const [name, setName] = useState(currentUser?.display_name || '');
  const [position, setPosition] = useState(() => localStorage.getItem('cgts_sign_position') || '');
  const [withDate, setWithDate] = useState(true);
  const [password, setPassword] = useState('');
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [box, setBox] = useState(signLastBox);
  const [withQr, setWithQr] = useState(() => localStorage.getItem('cgts_sign_qr') !== '0');
  const [qrReady, setQrReady] = useState(!!window.qrcode);
  const [vcode] = useState(signNewVerifyCode);
  const placedRef = useRef(false);
  const [dsig, setDsig] = useState(null);          // สถานะใบรับรอง (ระยะ 3)
  const [dsigMode, setDsigMode] = useState('');    // '' | personal | org
  const [certPass, setCertPass] = useState('');
  const lastPrior = prior.length ? prior[prior.length - 1] : null;
  const [stamp, setStamp] = useState(null);       // { url, aspect }
  const [docState, setDocState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bytesRef = useRef(null);
  const pdfRef = useRef(null);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const [view, setView] = useState({ w: 0, h: 0 });

  const loadSigs = () => api.getSignatures().then(d => {
    setSigs(d.items);
    setSigId(id => (id && d.items.some(s => s.id === id)) ? id : (d.items.find(s => s.is_default) || d.items[0] || {}).id || null);
  }).catch(e => setErr(e.message));

  useEffect(() => { loadSigs(); }, []);
  const loadDsig = () => {
    if (!isPdf) return;
    api.getDsig().then(d => {
      setDsig(d);
      const pref = localStorage.getItem('cgts_sign_dsig') || '';
      if (pref === 'personal' && d.personal && !d.personal.expired) setDsigMode('personal');
      else if (pref === 'org' && d.org?.available) setDsigMode('org');
    }).catch(() => {});
  };
  useEffect(() => { loadDsig(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  // โหลดไฟล์ต้นทาง
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) throw new Error('เปิดไฟล์ไม่ได้');
        const buf = await res.arrayBuffer();
        bytesRef.current = buf;
        if (isPdf) {
          const pdfjs = await signLoadLib('pdfjs');
          const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
          if (dead) return;
          pdfRef.current = pdf; setNumPages(pdf.numPages);
          // เริ่มที่หน้าที่มีผู้ลงนามก่อนหน้า ถ้าไม่มี → หน้าสุดท้าย (ตำแหน่งลงนามที่พบบ่อย)
          setPage(lastPrior && lastPrior.page >= 1 && lastPrior.page <= pdf.numPages ? lastPrior.page : pdf.numPages);
        } else {
          const blobUrl = URL.createObjectURL(new Blob([buf]));
          imgRef.current = await signLoadImage(blobUrl);
        }
        if (!dead) setDocState({ loading: false });
      } catch (e) {
        if (!dead) setDocState({ loading: false, error: /password|encrypt/i.test(e.message || '') ? 'ไฟล์ PDF นี้มีpassword — กรุณาปลดล็อกก่อนลงนาม' : (e.message || 'เปิดไฟล์ไม่ได้') });
      }
    })();
    return () => { dead = true; };
  }, []);

  // แสดงหน้าเอกสาร
  useEffect(() => {
    if (docState.loading || docState.error) return;
    let dead = false;
    (async () => {
      const maxW = Math.min(620, (wrapRef.current?.clientWidth || 620));
      const cv = canvasRef.current;
      const dpr = window.devicePixelRatio || 1;
      if (isPdf) {
        const p = await pdfRef.current.getPage(page);
        const v1 = p.getViewport({ scale: 1 });
        const k = Math.min(maxW / v1.width, 760 / v1.height);
        const vp = p.getViewport({ scale: k * dpr });
        cv.width = vp.width; cv.height = vp.height;
        await p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        if (!dead) setView({ w: vp.width / dpr, h: vp.height / dpr });
      } else {
        const im = imgRef.current;
        const k = Math.min(maxW / im.width, 760 / im.height, 1);
        cv.width = im.width * k * dpr; cv.height = im.height * k * dpr;
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        if (!dead) setView({ w: im.width * k, h: im.height * k });
      }
    })().catch(e => setErr(e.message));
    return () => { dead = true; };
  }, [docState, page]);

  useEffect(() => {
    if (!withQr || qrReady) return;
    signLoadLib('qr').then(() => setQrReady(true)).catch(e => { setWithQr(false); setErr(e.message); });
  }, [withQr]);
  const verify = withQr && qrReady ? { code: vcode, url: signVerifyUrl(vcode) } : null;

  // ภาพตัวอย่างกล่องลงนาม
  const sig = (sigs || []).find(s => s.id === sigId);
  useEffect(() => {
    let dead = false;
    (async () => {
      const im = sig?.image ? await signLoadImage(sig.image) : null;
      const c = signComposeStamp({ sigImg: im, note: note.trim(), name: name.trim(), position: position.trim(), dateText: withDate ? signThaiDate() : '', verify, scale: 2 });
      if (!dead) setStamp({ url: c.toDataURL('image/png'), aspect: c.height / c.width });
    })();
    return () => { dead = true; };
  }, [sig?.id, note, name, position, withDate, !!verify]);

  const boxH = stamp && view.w ? (box.w * view.w * stamp.aspect) / view.h : 0;
  const priorHere = prior.filter(p => !isPdf || (p.page || 1) === page);
  // ลงนามto จากผู้อื่น: วางกล่องto ใต้กล่องล่าสุดในหน้านั้นครั้งแรกที่รู้ขนาดกล่อง
  useEffect(() => {
    if (placedRef.current || !boxH || !priorHere.length) return;
    placedRef.current = true;
    const pos = signPlaceAfter(priorHere[priorHere.length - 1].box, box.w, boxH);
    if (pos) setBox(pos);
  }, [boxH, page]);
  useEffect(() => {   // ให้กล่องอยู่ในหน้าเสมอ
    if (!boxH) return;
    setBox(b => ({ ...b, x: Math.min(Math.max(0, b.x), 1 - b.w), y: Math.min(Math.max(0, b.y), Math.max(0, 1 - boxH)) }));
  }, [boxH]);

  const onDown = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, bx: box.x, by: box.y };
  };
  const onMove = (e) => {
    const d = dragRef.current; if (!d || !view.w) return;
    const nx = d.bx + (e.clientX - d.sx) / view.w, ny = d.by + (e.clientY - d.sy) / view.h;
    setBox(b => ({ ...b, x: Math.min(Math.max(0, nx), 1 - b.w), y: Math.min(Math.max(0, ny), Math.max(0, 1 - boxH)) }));
  };
  const onUp = () => { dragRef.current = null; };

  const submit = async () => {
    setErr('');
    if (!sig) { setErr('กรุณาเลือกลายเซ็น'); return; }
    if (!password) { setErr('กรุณายืนยันpassword'); return; }
    if (dsigMode === 'personal' && !certPass) { setErr('กรุณากรอกpasswordของใบรับรองดิจิทัล'); return; }
    setBusy(true);
    try {
      localStorage.setItem('cgts_sign_position', position.trim());
      localStorage.setItem('cgts_sign_box', JSON.stringify({ x: box.x, y: box.y, w: box.w }));
      localStorage.setItem('cgts_sign_qr', withQr ? '1' : '0');
      if (isPdf && dsig) localStorage.setItem('cgts_sign_dsig', dsigMode);
      const im = await signLoadImage(sig.image);
      const stampCv = signComposeStamp({ sigImg: im, note: note.trim(), name: name.trim(), position: position.trim(), dateText: withDate ? signThaiDate() : '', verify, scale: 4 });
      const aspect = stampCv.height / stampCv.width;
      let blob, outName;
      if (isPdf) {
        const PDFLib = await signLoadLib('pdflib');
        let pdf;
        try { pdf = await PDFLib.PDFDocument.load(bytesRef.current.slice(0)); }
        catch (e) { throw new Error(/encrypt/i.test(e.message || '') ? 'ไฟล์ PDF นี้มีการเข้ารหัส — กรุณาปลดล็อกก่อนลงนาม' : 'อ่านไฟล์ PDF ไม่ได้'); }
        const pg = pdf.getPage(page - 1);
        const rot = (((pg.getRotation().angle || 0) % 360) + 360) % 360;
        const cb = pg.getCropBox();
        const pw = cb.width, ph = cb.height;
        const VW = (rot === 90 || rot === 270) ? ph : pw, VH = (rot === 90 || rot === 270) ? pw : ph;
        const u1 = box.x * VW, v1 = box.y * VH, bw = box.w * VW, bh = bw * aspect;
        // แปลงพิกัดที่ผู้ใช้เห็น (หลังหมุนหน้า) → พิกัด PDF และหมุนภาพให้ตั้งตรงในมุมมอง
        const pos = rot === 90 ? { x: v1 + bh, y: u1 }
                  : rot === 180 ? { x: pw - u1, y: v1 + bh }
                  : rot === 270 ? { x: pw - v1 - bh, y: ph - u1 }
                  : { x: u1, y: ph - v1 - bh };
        const png = await pdf.embedPng(await new Promise(r => stampCv.toBlob(b => b.arrayBuffer().then(r), 'image/png')));
        pg.drawImage(png, { x: pos.x + cb.x, y: pos.y + cb.y, width: bw, height: bh, rotate: PDFLib.degrees(rot) });
        signStripSigFields(pdf, PDFLib);
        if (dsigMode) signAddSigPlaceholder(pdf, PDFLib, page - 1, {
          name: name.trim() || currentUser?.display_name || '',
          reason: note.trim() ? note.trim().slice(0, 200) : 'ลงนามพร้อมข้อสั่งการ',
        });
        blob = new Blob([await pdf.save({ useObjectStreams: !dsigMode, updateFieldAppearances: false })], { type: 'application/pdf' });
        outName = 'signed.pdf';
      } else {
        const src = imgRef.current;
        const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(src, 0, 0);
        const bw = box.w * c.width;
        ctx.drawImage(stampCv, box.x * c.width, box.y * c.height, bw, bw * aspect);
        const jpeg = /\.jpe?g$/i.test(file.sn || file.n || '');
        blob = await new Promise(r => c.toBlob(r, jpeg ? 'image/jpeg' : 'image/png', 0.92));
        outName = jpeg ? 'signed.jpg' : 'signed.png';
      }
      const fd = new FormData();
      fd.append('file_id', file.id);
      fd.append('signature_id', sig.id);
      fd.append('password', password);
      fd.append('note', note.trim());
      fd.append('meta', JSON.stringify({ page: isPdf ? page : null, box: [box.x, box.y, box.w, boxH], name: name.trim(), position: position.trim() }));
      fd.append('file', blob, outName);
      if (verify) fd.append('verify_code', vcode);
      if (requestStep) fd.append('request_step', requestStep);
      if (dsigMode) { fd.append('digital', dsigMode); if (dsigMode === 'personal') fd.append('cert_password', certPass); }
      const r = await api.signFile(fd);
      onDone && onDone(r);
    } catch (e) {
      setErr(e.message || 'ลงนามไม่สำเร็จ');
    }
    setBusy(false);
  };

  return ReactDOM.createPortal(
    <div className="overlay" style={{zIndex:300}}>
      <div className="modal" style={{maxWidth:1040,width:'100%'}}>
        <div className="modal-h">
          <div style={{minWidth:0}}>
            <h3 style={{margin:0,fontSize:17}}>ลงนามพร้อมข้อสั่งการ <span className="badge" style={{fontSize:11,marginLeft:6}}>ทดลอง</span></h3>
            <div className="sm muted" style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{requestStep ? 'ลงนามตามคำขอ · ' : ''}{file.n} — ไฟล์ต้นฉบับจะไม่ถูกแก้ไข ระบบบันทึกเป็นฉบับลงนามแยกต่างหาก</div>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={busy}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'grid',gridTemplateColumns:'minmax(0,1.6fr) minmax(260px,1fr)',gap:18,alignItems:'start'}}>
          <div ref={wrapRef} style={{display:'flex',flexDirection:'column',alignItems:'center',gap:8,minWidth:0}}>
            {isPdf && numPages > 1 && (
              <div className="vcenter" style={{gap:8}}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page<=1||busy} onClick={()=>setPage(p=>p-1)}>‹ ก่อนหน้า</button>
                <span className="sm tnum">หน้า {page} / {numPages}</span>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page>=numPages||busy} onClick={()=>setPage(p=>p+1)}>ถัดไป ›</button>
              </div>
            )}
            {docState.loading && <div style={{width:'100%'}}><Skel h={420}/></div>}
            {docState.error && <div className="notice notice-err" style={{width:'100%'}}><Icon name="alert"/><div>{docState.error}</div></div>}
            <div style={{position:'relative',width:view.w || undefined,height:view.h || undefined,boxShadow:'0 2px 12px rgba(0,0,0,.18)',display: docState.loading||docState.error ? 'none' : 'block',background:'#fff'}}>
              <canvas ref={canvasRef} style={{width:view.w,height:view.h,display:'block'}}/>
              {view.w > 0 && priorHere.map((p, i) => (
                <div key={i} title="กล่องลงนามของผู้ลงนามก่อนหน้า" style={{position:'absolute',left:p.box[0]*view.w,top:p.box[1]*view.h,width:p.box[2]*view.w,height:p.box[3]*view.h,
                  outline:'1.5px dashed rgba(100,100,100,.6)',pointerEvents:'none'}}>
                  <span className="tiny" style={{position:'absolute',top:-17,left:0,background:'rgba(255,255,255,.85)',color:'#555',padding:'0 4px',borderRadius:3}}>ลงนามแล้ว</span>
                </div>
              ))}
              {stamp && view.w > 0 && (
                <img src={stamp.url} alt="กล่องลงนาม" draggable={false}
                  onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
                  style={{position:'absolute',left:box.x*view.w,top:box.y*view.h,width:box.w*view.w,cursor:'move',touchAction:'none',
                          outline:'1.5px dashed var(--accent)',outlineOffset:2,background:'rgba(255,255,255,.12)'}}/>
              )}
            </div>
            {!docState.loading && !docState.error && <span className="hint">ลากกล่องลงนามไปยังตำแหน่งที่ต้องการ</span>}
          </div>

          <div style={{display:'flex',flexDirection:'column',gap:12}}>
            {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
            <div className="field">
              <label className="vcenter between">ลายเซ็น <button type="button" className="btn btn-ghost btn-sm" style={{padding:'2px 8px'}} onClick={()=>setShowMgr(true)}>จัดการลายเซ็น</button></label>
              {sigs === null ? <Skel h={60}/> : sigs.length === 0
                ? <button type="button" className="btn btn-outline" onClick={()=>setShowMgr(true)}>+ เพิ่มลายเซ็นก่อนลงนาม</button>
                : <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                    {sigs.map(s => (
                      <button key={s.id} type="button" onClick={()=>setSigId(s.id)} title={s.label}
                        style={{width:92,height:52,background:'#fff',borderRadius:8,padding:3,cursor:'pointer',border: s.id===sigId ? '2px solid var(--accent)' : '1px solid var(--line)'}}>
                        {s.image && <img src={s.image} alt={s.label} style={{maxWidth:'100%',maxHeight:'100%'}}/>}
                      </button>
                    ))}
                  </div>}
            </div>
            <div className="field">
              <label>ข้อสั่งการ / ความเห็น</label>
              <textarea className="input" rows={3} value={note} onChange={e=>setNote(e.target.value)} maxLength={2000} placeholder="เช่น ทราบ ดำเนินการตามเสนอ"/>
              <div className="vcenter" style={{gap:4,flexWrap:'wrap',marginTop:4}}>
                {['ทราบ', 'อนุมัติ', 'ดำเนินการตามเสนอ', 'ทราบ แจ้งผู้เกี่ยวข้อง'].map(t => (
                  <button key={t} type="button" className="btn btn-ghost btn-sm" style={{padding:'2px 8px'}} onClick={()=>setNote(n => n ? n + ' ' + t : t)}>{t}</button>))}
              </div>
            </div>
            <div className="field"><label>ชื่อผู้ลงนาม</label><input className="input" value={name} onChange={e=>setName(e.target.value)} maxLength={200}/></div>
            <div className="field"><label>ตำแหน่ง</label><input className="input" value={position} onChange={e=>setPosition(e.target.value)} maxLength={200} placeholder="เช่น ผู้อำนวยการสำนักนิติการ"/></div>
            <label className="vcenter sm" style={{gap:6}}><input type="checkbox" checked={withDate} onChange={e=>setWithDate(e.target.checked)}/> แสดงวันที่ลงนาม ({signThaiDate()})</label>
            <label className="vcenter sm" style={{gap:6}} title="ผู้รับเอกสารสแกน QR เพื่อตรวจว่าเอกสารลงนามในระบบจริงและไม่ถูกแก้ไข">
              <input type="checkbox" checked={withQr} onChange={e=>setWithQr(e.target.checked)}/> แสดง QR ตรวจสอบเอกสาร {withQr && <span className="tiny muted tnum">({signFmtCode(vcode)})</span>}
            </label>
            <div className="field">
              <label>ขนาดกล่องลงนาม</label>
              <input type="range" min="0.16" max="0.7" step="0.01" value={box.w} onChange={e=>{ const w = +e.target.value; setBox(b => ({ ...b, w, x: Math.min(b.x, 1 - w) })); }}/>
            </div>
            {isPdf && dsig && dsig.ready !== false && (dsig.personal || dsig.org?.available) && (
              <div className="field">
                <label>ลายเซ็นดิจิทัล (PAdES{dsig.tsa ? ' B-T' : ' B-B'})</label>
                <div style={{display:'flex',flexDirection:'column',gap:4}}>
                  <label className="vcenter sm" style={{gap:6}}><input type="radio" name="dsig" checked={!dsigMode} onChange={()=>setDsigMode('')}/> ไม่ใช้ (ภาพลงนามอย่างเดียว)</label>
                  {dsig.personal && <label className="vcenter sm" style={{gap:6,opacity: dsig.personal.expired ? .5 : 1}}>
                    <input type="radio" name="dsig" disabled={dsig.personal.expired} checked={dsigMode==='personal'} onChange={()=>setDsigMode('personal')}/>
                    ใบรับรองของฉัน — {dsig.personal.subject_cn}{dsig.personal.self_signed ? ' (ทดสอบ)' : ''}{dsig.personal.expired ? ' · หมดอายุ' : ''}</label>}
                  {dsig.org?.available && <label className="vcenter sm" style={{gap:6}}>
                    <input type="radio" name="dsig" checked={dsigMode==='org'} onChange={()=>setDsigMode('org')}/>
                    ตราประทับดิจิทัลของหน่วยงาน — {dsig.org.info?.subject_cn}{dsig.org.info?.self_signed ? ' (ทดสอบ)' : ''}</label>}
                </div>
                {dsigMode === 'personal' && <input className="input" type="password" style={{marginTop:6}} placeholder="passwordของใบรับรอง (.p12)" value={certPass}
                  onChange={e=>setCertPass(e.target.value)} autoComplete="off"/>}
                {dsigMode && <span className="hint">ตรวจลายเซ็นได้ใน Adobe Acrobat Reader · ถ้าไฟล์ต้นทางมีลายเซ็นดิจิทัลอยู่ ลายเซ็นเดิมจะไม่ติดมาในฉบับใหม่ (ฉบับเดิมยังเก็บและตรวจสอบได้)</span>}
              </div>
            )}
            {isPdf && dsig && dsig.ready !== false && !dsig.personal && !dsig.org?.available &&
              <span className="tiny muted">ลายเซ็นดิจิทัล PAdES: เพิ่มใบรับรองได้ที่ "ลายเซ็นของฉัน" → ใบรับรองดิจิทัลของฉัน</span>}
            <div className="field">
              <label>ยืนยันpassword <span className="req">*</span></label>
              <input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"
                onKeyDown={e=>{ if (e.key === 'Enter') submit(); }}/>
            </div>
          </div>
        </div>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !sig || docState.loading || !!docState.error}>
            {busy ? <LoadingSpinner/> : <><Icon name="stamp" style={{width:15,height:15}}/> ลงนามและบันทึกฉบับลงนาม</>}
          </button>
        </div>
      </div>
      {showMgr && <SignatureManagerModal onClose={()=>{ setShowMgr(false); loadSigs(); loadDsig(); }}/>}
    </div>, document.body);
}

/* ═════════════════════ ระยะ 2: ขอให้ลงนามto กันหลายคนตามลำดับ ═════════════════════ */
const SIGN_STEP_LABEL = {
  waiting:   { l:'รอคิว',      c:'',             ic:'clock' },
  pending:   { l:'รอลงนาม',    c:'badge-warn',   ic:'stamp' },
  signed:    { l:'ลงนามแล้ว',  c:'badge-ok',     ic:'check' },
  rejected:  { l:'ส่งคืน',      c:'badge-danger', ic:'x' },
  cancelled: { l:'ยกเลิก',      c:'',             ic:'x' },
};
const SIGN_REQ_LABEL = {
  pending:   { l:'กำลังลงนาม',  c:'badge-warn' },
  done:      { l:'ลงนามครบแล้ว', c:'badge-ok' },
  rejected:  { l:'ถูกส่งคืน',    c:'badge-danger' },
  cancelled: { l:'ยกเลิกแล้ว',   c:'' },
};
const signDT = (v) => v ? thDate(String(v).slice(0, 10)) + ' ' + String(v).slice(11, 16) + ' น.' : '';

/** ลำดับผู้ลงนาม: ① ชื่อ ✓ → ② ชื่อ (รอลงนาม) → … */
function SignChain({ steps }) {
  return (
    <div className="vcenter" style={{gap:4,flexWrap:'wrap'}}>
      {(steps || []).map((s, i) => {
        const st = SIGN_STEP_LABEL[s.status] || SIGN_STEP_LABEL.waiting;
        return (
          <React.Fragment key={s.id}>
            {i > 0 && <Icon name="chevR" style={{width:12,height:12,opacity:.5}}/>}
            <span className={'badge ' + st.c} style={{fontSize:11.5,gap:4,opacity: s.status === 'cancelled' ? .55 : 1}}
              title={[st.l, s.acted_at ? signDT(s.acted_at) : '', s.note ? 'เหตุผล: ' + s.note : ''].filter(Boolean).join(' · ')}>
              <Icon name={st.ic} style={{width:11,height:11}}/> {s.step_no}. {s.name || '-'}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
}

/** เลือกผู้ลงนามตามลำดับ แล้วส่งคำขอ */
function SignRequestModal({ file, onClose, onDone }) {
  const [users, setUsers] = useState(null);
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const labels = window.__ROLE_LABELS__ || {};

  useEffect(() => { api.getSigners().then(d => setUsers(d.users || [])).catch(e => setErr(e.message)); }, []);

  const byId = Object.fromEntries((users || []).map(u => [u.id, u]));
  const kw = q.trim().toLowerCase();
  const options = (users || []).filter(u => !picked.includes(u.id) &&
    (!kw || [u.display_name, u.group_name, roleLabel(u.role, labels)].some(v => String(v || '').toLowerCase().includes(kw)))).slice(0, 40);
  const move = (i, d) => setPicked(p => { const a = p.slice(); const j = i + d; if (j < 0 || j >= a.length) return p; [a[i], a[j]] = [a[j], a[i]]; return a; });

  const submit = async () => {
    setErr('');
    if (!picked.length) { setErr('กรุณาเลือกผู้ลงนามอย่างน้อย 1 คน'); return; }
    setBusy(true);
    try { await api.createSignRequest({ file_id: file.id, signers: picked, message: message.trim() }); onDone && onDone(); }
    catch (e) { setErr(e.message || 'ส่งคำขอไม่สำเร็จ'); }
    setBusy(false);
  };

  return ReactDOM.createPortal(
    <div className="overlay" style={{zIndex:300}}>
      <div className="modal" style={{maxWidth:640,width:'100%'}}>
        <div className="modal-h">
          <div style={{minWidth:0}}>
            <h3 style={{margin:0,fontSize:17}}>ขอให้ลงนามto กันตามลำดับ <span className="badge" style={{fontSize:11,marginLeft:6}}>ทดลอง</span></h3>
            <div className="sm muted" style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{file.n}</div>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={busy}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          <div className="notice notice-info"><Icon name="info"/><div className="sm">
            ผู้ลงนามคนแรกได้รับแจ้งเตือนทันที เมื่อลงนามแล้วระบบส่งto คนถัดไปตามลำดับ แต่ละคนลงนามto บนฉบับล่าสุด
            และกล่องลงนามจะถูกวางto ใต้กล่องของคนก่อนหน้าโดยอัตโนมัติ — ผู้ลงนามส่งคืนพร้อมเหตุผลได้</div></div>
          <div className="field">
            <label>ลำดับผู้ลงนาม ({picked.length}/10)</label>
            {picked.length === 0 && <div className="sm muted">ยังไม่ได้เลือก — เลือกจากรายชื่อด้านล่าง</div>}
            <div style={{display:'flex',flexDirection:'column',gap:6}}>
              {picked.map((id, i) => { const u = byId[id] || {}; return (
                <div key={id} className="vcenter" style={{gap:8,padding:'6px 10px',border:'1px solid var(--line)',borderRadius:8}}>
                  <span className="badge badge-maroon tnum" style={{fontSize:11}}>{i + 1}</span>
                  <span style={{flex:1,minWidth:0}}>{u.display_name} <span className="tiny muted">· {roleLabel(u.role, labels)}{u.group_name ? ' · ' + u.group_name : ''}</span></span>
                  <button type="button" className="icon-btn" style={{width:26,height:26}} title="เลื่อนขึ้น" disabled={i === 0} onClick={()=>move(i, -1)}><Icon name="chevD" style={{width:14,height:14,transform:'rotate(180deg)'}}/></button>
                  <button type="button" className="icon-btn" style={{width:26,height:26}} title="เลื่อนลง" disabled={i === picked.length - 1} onClick={()=>move(i, 1)}><Icon name="chevD" style={{width:14,height:14}}/></button>
                  <button type="button" className="icon-btn" style={{width:26,height:26}} title="นำออก" onClick={()=>setPicked(p => p.filter(x => x !== id))}><Icon name="x" style={{width:14,height:14}}/></button>
                </div>); })}
            </div>
          </div>
          <div className="field">
            <label>เพิ่มผู้ลงนาม</label>
            <input className="input" value={q} onChange={e=>setQ(e.target.value)} placeholder="ค้นหาชื่อ บทบาท หรือกลุ่มงาน"/>
            <div style={{maxHeight:200,overflowY:'auto',marginTop:6,border:'1px solid var(--line)',borderRadius:8}}>
              {users === null ? <div style={{padding:8}}><Skel h={40}/></div>
                : options.length === 0 ? <div className="sm muted" style={{padding:10}}>ไม่พบรายชื่อ</div>
                : options.map(u => (
                  <button key={u.id} type="button" disabled={picked.length >= 10} onClick={()=>setPicked(p => [...p, u.id])}
                    style={{display:'flex',width:'100%',textAlign:'left',gap:8,padding:'7px 10px',border:0,borderBottom:'1px solid var(--line)',background:'transparent',cursor:'pointer',color:'inherit',font:'inherit'}}>
                    <Icon name="plus" style={{width:14,height:14,color:'var(--accent)'}}/>
                    <span>{u.display_name} <span className="tiny muted">· {roleLabel(u.role, labels)}{u.group_name ? ' · ' + u.group_name : ''}</span></span>
                  </button>))}
            </div>
          </div>
          <div className="field">
            <label>ข้อความถึงผู้ลงนาม</label>
            <textarea className="input" rows={2} value={message} onChange={e=>setMessage(e.target.value)} maxLength={1000} placeholder="เช่น เสนอเพื่อโปรดพิจารณาลงนาม"/>
          </div>
        </div>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !picked.length}>
            {busy ? <LoadingSpinner/> : <><Icon name="send" style={{width:15,height:15}}/> ส่งคำขอลงนาม</>}
          </button>
        </div>
      </div>
    </div>, document.body);
}

/** ส่งคืนไม่ลงนาม — ต้องระบุเหตุผล */
function SignRejectModal({ fileName, onClose, onDone, requestId }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (!note.trim()) { setErr('กรุณาระบุเหตุผล'); return; }
    setBusy(true); setErr('');
    try { await api.rejectSignRequest(requestId, note.trim()); onDone && onDone(); }
    catch (e) { setErr(e.message || 'ส่งคืนไม่สำเร็จ'); }
    setBusy(false);
  };
  return ReactDOM.createPortal(
    <div className="overlay" style={{zIndex:310}}>
      <div className="modal" style={{maxWidth:460,width:'100%'}}>
        <div className="modal-h"><h3 style={{margin:0,fontSize:16}}>ส่งคืนเอกสาร (ไม่ลงนาม)</h3>
          <button className="icon-btn" onClick={onClose} disabled={busy}><Icon name="x"/></button></div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:10}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          <div className="sm muted">{fileName} — คำขอจะสิ้นสุด และระบบแจ้งผู้ขอลงนามพร้อมเหตุผล</div>
          <textarea className="input" rows={3} autoFocus value={note} onChange={e=>setNote(e.target.value)} maxLength={1000} placeholder="เหตุผลที่ส่งคืน เช่น ขอให้แก้ไขข้อความหน้า 2"/>
        </div>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>ยกเลิก</button>
          <button type="button" className="btn btn-danger" onClick={submit} disabled={busy}>{busy ? <LoadingSpinner/> : 'ส่งคืน'}</button>
        </div>
      </div>
    </div>, document.body);
}

/** การ์ดคำขอลงนาม 1 รายการ (ใช้ในแท็บไฟล์ของsubject และหน้าคำขอที่ฉันส่ง) */
function SignRequestCard({ r, currentUser, onSign, onChanged, showCase, onOpenCase }) {
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const st = SIGN_REQ_LABEL[r.status] || SIGN_REQ_LABEL.pending;
  const me = Number(currentUser?.id);
  const myStep = r.status === 'pending' && (r.steps || []).find(s => s.status === 'pending' && Number(s.user_id) === me);
  const canCancel = r.status === 'pending' && (Number(r.created_by) === me || currentUser?.role === 'admin');
  const cancel = async () => {
    if (!confirm('ยกเลิกคำขอลงนามนี้?')) return;
    setBusy(true);
    try { await api.cancelSignRequest(r.id); onChanged && onChanged(); } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div style={{border:'1px solid var(--line)',borderRadius:10,padding:'10px 12px',display:'flex',flexDirection:'column',gap:6,
                 borderLeft: myStep ? '3px solid var(--warn)' : undefined}}>
      <div className="vcenter between" style={{gap:8,flexWrap:'wrap'}}>
        <div className="vcenter" style={{gap:8,minWidth:0}}>
          <Icon name="stamp" style={{width:15,height:15,color:'var(--accent)'}}/>
          <span style={{fontWeight:500,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.root_name || 'ไฟล์'}</span>
          <span className={'badge ' + st.c} style={{fontSize:11}}>{st.l}</span>
        </div>
        <div className="vcenter" style={{gap:6}}>
          {showCase && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>onOpenCase && onOpenCase(r.case_id)}>{r.case_id}</button>}
          {myStep && onSign && <button type="button" className="btn btn-primary btn-sm" onClick={()=>onSign(r, myStep)}><Icon name="stamp" style={{width:13,height:13}}/> ลงนาม</button>}
          {myStep && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setRejecting(true)}>ส่งคืน</button>}
          {canCancel && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={cancel}>ยกเลิกคำขอ</button>}
        </div>
      </div>
      <SignChain steps={r.steps}/>
      <div className="tiny muted">ขอโดย {r.created_by_name || '-'} · {signDT(r.created_at)}{r.message ? ' · ' + r.message : ''}</div>
      {rejecting && <SignRejectModal fileName={r.root_name} requestId={r.id} onClose={()=>setRejecting(false)}
        onDone={()=>{ setRejecting(false); onChanged && onChanged(); }}/>}
    </div>
  );
}

/** คำขอลงนามของsubject (แสดงเหนือรายการไฟล์ เมื่อมีคำขอ) */
function CaseSignRequests({ caseId, reloadKey, currentUser, onSign, onChanged }) {
  const [items, setItems] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const load = () => api.getCaseSignRequests(caseId).then(d => setItems(d.items || [])).catch(() => setItems([]));
  useEffect(() => { load(); }, [caseId, reloadKey]);
  if (!items.length) return null;
  const active = items.filter(r => r.status === 'pending');
  const shown = showAll ? items : (active.length ? active : items.slice(0, 1));
  return (
    <div style={{display:'flex',flexDirection:'column',gap:8}}>
      <div className="vcenter between">
        <span className="sm" style={{fontWeight:600}}>คำขอลงนาม <span className="badge" style={{fontSize:10.5}}>ทดลอง</span></span>
        {items.length > shown.length && <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setShowAll(true)}>ดูทั้งหมด ({items.length})</button>}
      </div>
      {shown.map(r => <SignRequestCard key={r.id} r={r} currentUser={currentUser} onSign={onSign}
        onChanged={()=>{ load(); onChanged && onChanged(); }}/>)}
    </div>
  );
}

/** หน้า "เอกสารรอลงนาม": รอฉันลงนาม + คำขอที่ฉันส่ง */
function SignQueuePage({ currentUser, onOpenCase, onChanged }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [signing, setSigning] = useState(null);     // item ของ pending
  const [rejecting, setRejecting] = useState(null);
  const load = () => api.getMySignRequests().then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const changed = () => { load(); onChanged && onChanged(); };

  return (
    <div className="grid" style={{gap:18}}>
      <div>
        <h2 style={{margin:0,fontSize:20}}>เอกสารรอลงนาม <span className="badge" style={{fontSize:11,verticalAlign:'middle'}}>ทดลอง</span></h2>
        <div className="sm muted">เอกสารที่ถึงลำดับลงนามของท่าน และคำขอลงนามที่ท่านส่ง</div>
      </div>
      {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
      {data && data.ready === false && <div className="notice notice-info"><Icon name="info"/><div>ระบบกำลังปรับโครงสร้างฐานข้อมูล — โหลดหน้าใหม่อีกครั้ง</div></div>}

      <div className="card" style={{padding:16}}>
        <h3 style={{fontSize:15,margin:'0 0 10px'}}>รอท่านลงนาม {data && <span className="badge badge-warn" style={{fontSize:11}}>{data.pending.length}</span>}</h3>
        {!data ? <Skel h={70}/> : data.pending.length === 0 ? <div className="sm muted">ไม่มีเอกสารรอลงนาม</div> :
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {data.pending.map(p => (
              <div key={p.step_id} style={{border:'1px solid var(--line)',borderLeft:'3px solid var(--warn)',borderRadius:10,padding:'10px 12px',display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
                <Icon name="file" style={{width:18,height:18,color:/\.pdf$/i.test(p.file.sn || '') ? '#ef4444' : 'var(--maroon)'}}/>
                <div style={{flex:1,minWidth:220}}>
                  <div style={{fontWeight:500}}>{p.file.n}</div>
                  <div className="tiny muted">{p.case_id}{p.subject ? ' · ' + p.subject : ''}</div>
                  <div className="tiny muted">ขอโดย {p.created_by_name || '-'} · {signDT(p.created_at)} · ลำดับที่ {p.step_no}/{p.total_steps}{p.message ? ' · ' + p.message : ''}</div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={()=>setSigning(p)}><Icon name="stamp" style={{width:13,height:13}}/> ลงนาม</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setRejecting(p)}>ส่งคืน</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={()=>onOpenCase && onOpenCase(p.case_id)}>เClose subject</button>
              </div>))}
          </div>}
      </div>

      <div className="card" style={{padding:16}}>
        <h3 style={{fontSize:15,margin:'0 0 10px'}}>คำขอที่ท่านส่ง</h3>
        {!data ? <Skel h={70}/> : data.sent.length === 0 ? <div className="sm muted">ยังไม่มีคำขอ — ขอลงนามได้จากแท็บไฟล์ของsubject (ปุ่ม <Icon name="send" style={{width:12,height:12,verticalAlign:'-2px'}}/>)</div> :
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {data.sent.map(r => <SignRequestCard key={r.id} r={r} currentUser={currentUser} showCase onOpenCase={onOpenCase} onChanged={changed}/>)}
          </div>}
      </div>

      {signing && <SignFileModal file={signing.file} currentUser={currentUser} prior={signing.prior} requestStep={signing.step_id}
        onClose={()=>setSigning(null)} onDone={()=>{ setSigning(null); changed(); }}/>}
      {rejecting && <SignRejectModal fileName={rejecting.file.n} requestId={rejecting.request_id}
        onClose={()=>setRejecting(null)} onDone={()=>{ setRejecting(null); changed(); }}/>}
    </div>
  );
}

Object.assign(window, { SignatureManagerModal, SignFileModal, orderSignedFiles, signCanSign, signPriorFromFiles,
  SignRequestModal, CaseSignRequests, SignQueuePage, DigitalSignSettingsPage, DSIG_SETTINGS_INFO });
