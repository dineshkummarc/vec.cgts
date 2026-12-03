/* ============================================================
   admin-officers.jsx — หน้าจัดการข้อมูลนิติกร (Admin)
   ============================================================ */

const EMPTY_OFFICER = {
  id: '', name: '', job_title: '', duty: '', group_name: '', init: '', active: 1,
};

/* สร้าง ID ถัดไปจากรายการที่มีอยู่ (o1, o2, … → oN+1) */
function nextOfficer(officers) {
  const nums = officers
    .map(o => parseInt((o.id || '').replace(/^o/, ''), 10))
    .filter(n => !isNaN(n));
  const nextNum = nums.length > 0 ? Math.max(...nums) + 1 : 1;
  return { ...EMPTY_OFFICER, id: `o${nextNum}`, _new: true };
}

/* ── Modal เพิ่ม / แก้ไข บุคลากร ─────────────────────────── */
function OfficerModal({ officer, lookupTitles, onSave, onClose }) {
  const isNew = !officer?.id || officer._new;
  const [form, setForm] = React.useState({ ...EMPTY_OFFICER, ...(officer || {}) });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');

  const set = (k, v) => setForm(s => ({ ...s, [k]: v }));

  async function save() {
    if (!form.id.trim())   { setErr('ไม่สามารถระบุรหัสบุคลากรได้'); return; }
    if (!form.name.trim()) { setErr('กรุณาระบุชื่อ-นามสกุล'); return; }
    setBusy(true); setErr('');
    try {
      const saved = isNew
        ? await api.createOfficer(form)
        : await api.updateOfficer(form.id, form);
      onSave(saved);
    } catch(e) {
      setErr(e.message || 'เกิดข้อผิดพลาด');
    } finally { setBusy(false); }
  }

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:520}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter">
            <Icon name="users" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>{isNew ? 'เพิ่มบุคลากร' : 'แก้ไขข้อมูลบุคลากร'}</h3>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>

        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {err && <div className="notice notice-warn"><Icon name="alert"/><span>{err}</span></div>}

          <div className="grid" style={{gridTemplateColumns:'1fr 1fr',gap:12}}>
            <label className="lbl">
              รหัสบุคลากร
              <input className="input" value={form.id} disabled
                style={{background:'var(--surface-2)',cursor:'default',color:'var(--ink-3)'}}/>
              {isNew && <span className="tiny muted">สร้างอัตโนมัติ</span>}
            </label>
            <label className="lbl">
              ตัวย่อ (init)
              <input className="input" value={form.init} placeholder="เช่น กก"
                onChange={e=>set('init', e.target.value)}/>
            </label>
          </div>

          <label className="lbl">
            ชื่อ-นามสกุล <span style={{color:'var(--red)'}}>*</span>
            <input className="input" value={form.name} placeholder="นางสาว..."
              onChange={e=>set('name', e.target.value)}/>
          </label>

          <label className="lbl">
            ตำแหน่ง (job_title)
            {lookupTitles && lookupTitles.length > 0 ? (
              <LookupSelect value={form.job_title||''} items={lookupTitles}
                placeholder="— เลือกตำแหน่ง —"
                onChange={v=>set('job_title', v)}/>
            ) : (
              <input className="input" value={form.job_title} placeholder="นิติกรปฏิบัติการ"
                onChange={e=>set('job_title', e.target.value)}/>
            )}
          </label>

          <label className="lbl">
            หน้าที่ / ตำแหน่งในหน้าที่ (duty)
            <input className="input" value={form.duty} placeholder="ผู้อำนวยการกลุ่มงาน..."
              onChange={e=>set('duty', e.target.value)}/>
            <span className="tiny muted">กรณีมีตำแหน่งบริหารเพิ่มเติม</span>
          </label>

          {form.group_name && (
            <label className="lbl">
              กลุ่มงาน (สายงาน)
              <div className="input" style={{background:'var(--surface-2)',color:'var(--ink-3)',cursor:'default'}}>
                {form.group_name}
              </div>
              <span className="tiny faint">กำหนดอัตโนมัติจากกลุ่มที่สังกัด — แก้ไขได้ที่ จัดการกลุ่ม</span>
            </label>
          )}

          <label className="lbl" style={{flexDirection:'row',alignItems:'center',gap:10,cursor:'pointer'}}>
            <input type="checkbox" checked={!!form.active}
              onChange={e=>set('active', e.target.checked ? 1 : 0)}/>
            ยังปฏิบัติหน้าที่ (active)
          </label>
        </div>

        <div className="modal-f">
          <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>
            <Icon name="check" style={{width:16,height:16}}/> {busy ? 'กำลังบันทึก…' : 'บันทึก'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Modal นำเข้าบุคลากรจาก ZIP ─────────────────────────── */
function ImportModal({ onDone, onClose, onCsv }) {
  const [file, setFile]     = React.useState(null);
  const [busy, setBusy]     = React.useState(false);
  const [result, setResult] = React.useState(null);
  const [err, setErr]       = React.useState('');
  const fileRef             = React.useRef(null);

  async function doImport() {
    if (!file) { setErr('กรุณาเลือกไฟล์ ZIP'); return; }
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('api/officers_transfer.php', { method:'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'นำเข้าล้มเหลว');
      setResult(data);
      onDone();
    } catch(e) { setErr(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:480}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter">
            <Icon name="upload" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>นำเข้าข้อมูลบุคลากร</h3>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {!result ? (
            <>
              <div className="notice" style={{background:'var(--surface-2)',border:'1px solid var(--border)',borderRadius:8,padding:'10px 12px',fontSize:13,gap:8}}>
                <Icon name="alert" style={{width:14,height:14,color:'var(--warn)',flexShrink:0}}/>
                <span><b>.zip</b> — ไฟล์ที่ส่งออกจากระบบนี้ (ข้อมูลที่มีอยู่แล้วจะถูกอัปเดต)<br/>
                  <b>.csv</b> — โครงสร้างบุคลากร: บุคลากร + บัญชี + กลุ่มงาน/หัวหน้ากลุ่ม + ยุติการทำงานผู้ที่ไม่มีในไฟล์</span>
              </div>
              {err && <div className="notice notice-warn"><Icon name="alert"/><span>{err}</span></div>}
              <label className="lbl">
                ไฟล์ ZIP หรือ CSV <span style={{color:'var(--red)'}}>*</span>
                <div className="vcenter" style={{gap:8}}>
                  <input ref={fileRef} type="file" accept=".zip,application/zip,.csv,text/csv" style={{display:'none'}}
                    onChange={e=>{ const f = e.target.files?.[0]||null;
                      // ไฟล์ CSV = โครงสร้างบุคลากร → ส่งต่อไปหน้านำเข้า CSV (ตรวจสอบก่อนนำเข้า)
                      if (f && /\.csv$/i.test(f.name) && onCsv) { onCsv(f); return; }
                      setFile(f); }}/>
                  <button className="btn btn-outline" type="button" onClick={()=>fileRef.current?.click()}>
                    <Icon name="paperclip" style={{width:15,height:15}}/> เลือกไฟล์
                  </button>
                  <span className="sm muted">{file ? file.name : 'ยังไม่ได้เลือก'}</span>
                </div>
              </label>
            </>
          ) : (
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              <div className="notice notice-ok">
                <Icon name="checkCircle" style={{width:18,height:18}}/>
                <div>
                  <div style={{fontWeight:600}}>นำเข้าสำเร็จ</div>
                  <div className="sm">บุคลากร {result.imported} รายการ · ภาพ {result.avatars_imported} รูป</div>
                </div>
              </div>
              {result.errors?.length > 0 && (
                <div className="notice notice-warn" style={{flexDirection:'column',alignItems:'flex-start',gap:4}}>
                  <div className="vcenter" style={{gap:6}}><Icon name="alert" style={{width:14,height:14}}/><b>พบข้อผิดพลาด {result.errors.length} รายการ</b></div>
                  <ul style={{margin:'4px 0 0 18px',padding:0,fontSize:12}}>
                    {result.errors.map((e,i)=><li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="modal-f">
          {!result ? (
            <>
              <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
              <button className="btn btn-primary" disabled={busy||!file} onClick={doImport}>
                <Icon name="upload" style={{width:15,height:15}}/> {busy ? 'กำลังนำเข้า…' : 'นำเข้า'}
              </button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={onClose}>ปิด</button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── หน้าหลัก จัดการบุคลากร ──────────────────────────────── */
/* ── Modal สร้างบัญชีผู้ใช้จากบุคลากร ─────────────────────── */
function CreateUserForOfficerModal({ officer, roleLabels, onCreated, onClose }) {
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState(() => window.genPassword ? window.genPassword() : '');
  const [role, setRole]         = React.useState('officer');
  const [busy, setBusy]         = React.useState(false);
  const [err, setErr]           = React.useState('');
  const [done, setDone]         = React.useState(null); // { user, password }

  async function create() {
    const u = username.trim();
    if (!u) { setErr('กรุณาระบุชื่อผู้ใช้'); return; }
    if (!/^[a-zA-Z0-9_@.]+$/.test(u)) { setErr('ชื่อผู้ใช้ใช้ได้เฉพาะ a-z A-Z 0-9 _ @ .'); return; }
    if (password.length < 6) { setErr('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'); return; }
    setBusy(true); setErr('');
    try {
      const saved = await apiFetch('/api/users.php', { method:'POST', body: JSON.stringify({
        username: u, password, role: role || null, officer_id: officer.id, display_name: officer.name, must_change_password: true,
      })});
      setDone({ user: saved, password });
      onCreated(saved);
    } catch(e) {
      setErr(e.message || 'เกิดข้อผิดพลาด');
    } finally { setBusy(false); }
  }

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:460}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter">
            <Icon name="user" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>สร้างบัญชีผู้ใช้</h3>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>

        {done ? (
          <>
            <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:12}}>
              <div className="notice notice-ok"><Icon name="checkCircle"/><span>สร้างบัญชีให้ <b>{officer.name}</b> เรียบร้อย</span></div>
              <table className="tbl"><tbody>
                <tr><td className="muted">ชื่อผู้ใช้</td><td className="tnum" style={{fontWeight:600}}>{done.user.username}</td></tr>
                <tr><td className="muted">รหัสผ่าน</td><td className="tnum" style={{fontWeight:600}}>{done.password}</td></tr>
                <tr><td className="muted">บทบาท</td><td>{roleLabel(done.user.role, roleLabels)}</td></tr>
              </tbody></table>
              <div className="tiny muted">รหัสผ่านจะแสดงครั้งเดียว — กรุณาจดหรือพิมพ์เก็บไว้ก่อนปิดหน้าต่าง · ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าใช้ครั้งแรก</div>
            </div>
            <div className="modal-f" style={{display:'flex',justifyContent:'flex-end',gap:8}}>
              {window.printCredentials && (
                <button className="btn btn-outline" onClick={()=>window.printCredentials([{ display_name: officer.name, username: done.user.username, password: done.password }])}>
                  พิมพ์
                </button>
              )}
              <button className="btn btn-primary" onClick={onClose}>ปิด</button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
              {err && <div className="notice notice-warn"><Icon name="alert"/><span>{err}</span></div>}
              <div className="sm">
                บุคลากร: <b>{officer.name}</b> <span className="muted">({officer.id})</span>
                {officer.group_name && <div className="tiny muted">{officer.group_name}</div>}
              </div>
              <label className="lbl">
                ชื่อผู้ใช้ (username) *
                <input className="input" value={username} autoFocus placeholder="เช่น somchai.j"
                  onChange={e=>setUsername(e.target.value)}/>
              </label>
              <label className="lbl">
                รหัสผ่าน *
                <div className="vcenter" style={{gap:6}}>
                  <input className="input tnum" style={{flex:1}} value={password} onChange={e=>setPassword(e.target.value)}/>
                  {window.genPassword && (
                    <button type="button" className="icon-btn" title="สุ่มรหัสผ่านใหม่" onClick={()=>setPassword(window.genPassword())}>
                      <Icon name="refresh" style={{width:15,height:15}}/>
                    </button>
                  )}
                </div>
              </label>
              <label className="lbl">
                บทบาท
                <select className="input" value={role} onChange={e=>setRole(e.target.value)}>
                  <option value="">ไม่กำหนดบทบาท (ยึดตามกลุ่ม)</option>
                  {ROLE_ORDER.map(r=><option key={r} value={r}>{roleLabel(r, roleLabels)}</option>)}
                </select>
              </label>
            </div>
            <div className="modal-f" style={{display:'flex',justifyContent:'flex-end',gap:8}}>
              <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
              <button className="btn btn-primary" disabled={busy} onClick={create}>
                {busy ? 'กำลังสร้าง…' : 'สร้างบัญชี'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Modal นำเข้าโครงสร้างบุคลากร (CSV) — บุคลากร + บัญชี + กลุ่ม/หัวหน้ากลุ่ม + ยุติการทำงาน ── */
const PERSONNEL_CSV_HEAD = ['officer_id','name','job_title','duty','group_name','init','username','role','group_leader_role','extra_roles'];
function downloadPersonnelTemplate() {
  const rows = [PERSONNEL_CSV_HEAD.join(','),
    'o8,นายตัวอย่าง ผู้อำนวยการ,นิติกรชำนาญการพิเศษ,ผู้อำนวยการสำนักนิติการ,กลุ่มงานตัวอย่าง,ตอ,sample,dir_admin,dir_legal,',
    ',นางสาวตัวอย่าง เจ้าหน้าที่,พนักงานบริหารทั่วไป,,กลุ่มงานตัวอย่าง,ตย,sample2,officer,,clerk|head_secretary'];
  const blob = new Blob(['﻿' + rows.join('\r\n') + '\r\n'], { type:'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'personnel-template.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PersonnelImportModal({ roleLabels, initialFile, onDone, onClose }) {
  const [file, setFile]   = React.useState(initialFile || null);
  const [sync, setSync]   = React.useState(true);
  const [pwd, setPwd]     = React.useState('');
  const [busy, setBusy]   = React.useState(false);
  const [err, setErr]     = React.useState('');
  const [preview, setPreview] = React.useState(null);
  const [done, setDone]   = React.useState(null);
  const fileRef = React.useRef(null);
  const rl = r => r ? ((roleLabels && roleLabels[r]) || r) : '';

  async function run(dry) {
    if (!file) { setErr('กรุณาเลือกไฟล์ CSV'); return; }
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (dry) fd.append('dry_run', '1');
      if (sync) fd.append('sync', '1');
      fd.append('default_password', pwd);
      const res = await apiFetch('/api/personnel_import.php', { method:'POST', body: fd });
      if (dry) setPreview(res);
      else if (res.blocked) { setPreview(res); setErr('พบข้อผิดพลาด — แก้ไขไฟล์แล้วตรวจสอบใหม่'); }
      else { setDone(res); onDone && onDone(); }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const view = done || preview;
  const S = view?.summary;
  const actLabel = { create:'สร้างใหม่', update:'อัปเดต', reactivate:'เปิดใช้งานอีกครั้ง' };

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth: view ? 980 : 560}}>
        <div className="modal-h">
          <div className="vcenter">
            <Icon name="users" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>นำเข้าโครงสร้างบุคลากร (CSV)</h3>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {err && <div className="notice notice-warn"><Icon name="alert"/><span>{err}</span></div>}
          {done && <div className="notice notice-ok"><Icon name="checkCircle"/><div>
            <b>นำเข้าเรียบร้อย</b> — บุคลากร {S.rows} คน (ใหม่ {S.officer_new}) · บัญชีใหม่ {S.user_new} · ยุติการทำงาน {S.deactivate} คน
          </div></div>}

          {!view && <>
            <div className="notice notice-info"><Icon name="info"/><div className="sm">
              หนึ่งแถวต่อหนึ่งคน: บุคลากร + บัญชีผู้ใช้ + กลุ่มงาน — ผู้ที่มีหลายบทบาทให้ใส่ <b>role</b> (บทบาทส่วนตัว)
              และ <b>group_leader_role</b> (บทบาทหัวหน้ากลุ่มของ group_name) เช่น ผอ.สำนักที่เป็น ผอ.กลุ่มด้วย
              → role = dir_admin, group_leader_role = dir_legal
              <div style={{marginTop:6}}><button type="button" className="btn btn-ghost btn-sm" onClick={downloadPersonnelTemplate}>
                <Icon name="download" style={{width:14,height:14}}/> ดาวน์โหลดแม่แบบ CSV</button></div>
            </div></div>
            <label className="lbl">ไฟล์ CSV <span style={{color:'var(--red)'}}>*</span>
              <div className="vcenter" style={{gap:8}}>
                <input ref={fileRef} type="file" accept=".csv,text/csv" style={{display:'none'}} onChange={e=>setFile(e.target.files?.[0]||null)}/>
                <button className="btn btn-outline" type="button" onClick={()=>fileRef.current?.click()}>
                  <Icon name="paperclip" style={{width:15,height:15}}/> เลือกไฟล์</button>
                <span className="sm muted">{file ? file.name : 'ยังไม่ได้เลือก'}</span>
              </div>
            </label>
            <label className="lbl">รหัสผ่านเริ่มต้นของบัญชีใหม่
              <input className="input" type="text" value={pwd} onChange={e=>setPwd(e.target.value)} placeholder="อย่างน้อย 6 ตัวอักษร — ผู้ใช้ต้องเปลี่ยนเมื่อเข้าใช้ครั้งแรก"/>
            </label>
            <label className="vcenter sm" style={{gap:8,alignItems:'flex-start'}}>
              <input type="checkbox" checked={sync} onChange={e=>setSync(e.target.checked)} style={{marginTop:3}}/>
              <span><b>บุคลากรที่ไม่มีในไฟล์ ถือว่ายุติการทำงาน</b> — ปิดใช้งานบุคลากรและบัญชีผู้ใช้ที่ผูกอยู่
                (บัญชีผู้บริหาร สอศ. และผู้ดูแลระบบที่ไม่ได้ผูกกับบุคลากรจะไม่ถูกแตะต้อง)</span>
            </label>
          </>}

          {view && <>
            {!done && <div className="notice notice-info"><Icon name="info"/><div className="sm">
              ตรวจสอบแล้ว (ยังไม่บันทึก): {S.rows} คน · บุคลากรใหม่ {S.officer_new} · บัญชีใหม่ {S.user_new}
              {sync && <> · <b>ยุติการทำงาน {S.deactivate} คน</b></>}
              {S.errors > 0 && <> · <b style={{color:'var(--red)'}}>ผิดพลาด {S.errors} แถว</b></>}
            </div></div>}
            <div style={{overflow:'auto',maxHeight:'45vh',minHeight:120,flexShrink:0,border:'1px solid var(--line)',borderRadius:8}}>
              <table className="tbl" style={{fontSize:12.5,width:'100%'}}>
                <thead><tr><th>#</th><th>ชื่อ</th><th>รหัส</th><th>กลุ่มงาน</th><th>บัญชี</th><th>บทบาท</th><th>หัวหน้ากลุ่ม</th><th>หมายเหตุ</th></tr></thead>
                <tbody>{view.rows.map(r => (
                  <tr key={r.line} style={r.status==='error' ? {background:'var(--danger-bg, #fde8e8)'} : null}>
                    <td className="faint">{r.line}</td>
                    <td>{r.name}</td>
                    <td className="tnum">{r.officer_id} {r.officer_action && <span className="faint tiny">{actLabel[r.officer_action]}</span>}</td>
                    <td>{r.group_name}</td>
                    <td>{r.username || <span className="faint">—</span>} {r.user_action && <span className="faint tiny">{actLabel[r.user_action]}</span>}</td>
                    <td>{rl(r.role)}</td>
                    <td>{rl(r.group_leader_role)}</td>
                    <td className={r.status==='error' ? '' : 'faint'} style={r.status==='error' ? {color:'var(--red)'} : null}>{r.message}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            {sync && view.deactivate?.length > 0 && (
              <div className="notice notice-warn" style={{flexDirection:'column',alignItems:'flex-start',gap:4}}>
                <b className="vcenter" style={{gap:6}}><Icon name="alert" style={{width:14,height:14}}/> ยุติการทำงาน {view.deactivate.length} คน</b>
                <ul style={{margin:'2px 0 0 18px',padding:0,fontSize:12.5}}>
                  {view.deactivate.map(d => <li key={d.officer_id}>{d.name} ({d.officer_id}){d.username ? ` — ปิดบัญชี ${d.username}` : ''}</li>)}
                </ul>
              </div>
            )}
          </>}
        </div>
        <div className="modal-f">
          {done ? <button className="btn btn-primary" onClick={onClose}>ปิด</button> : preview ? <>
            <button className="btn btn-outline" disabled={busy} onClick={()=>{ setPreview(null); setErr(''); }}>ย้อนกลับ</button>
            <button className="btn btn-primary" disabled={busy || S.errors > 0} onClick={()=>run(false)}>
              <Icon name="check" style={{width:15,height:15}}/> {busy ? 'กำลังนำเข้า…' : 'ยืนยันนำเข้า'}</button>
          </> : <>
            <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
            <button className="btn btn-primary" disabled={busy || !file} onClick={()=>run(true)}>
              <Icon name="search" style={{width:15,height:15}}/> {busy ? 'กำลังตรวจสอบ…' : 'ตรวจสอบก่อนนำเข้า'}</button>
          </>}
        </div>
      </div>
    </div>
  );
}

function OfficerManagePage({ roleLabels }) {
  const [officers, setOfficers]         = React.useState([]);
  const [loading, setLoading]           = React.useState(true);
  const [modal, setModal]               = React.useState(null);
  const [showImport, setShowImport]     = React.useState(false);
  const [showPersonnel, setShowPersonnel] = React.useState(false);
  const [exporting, setExporting]       = React.useState(false);
  const [q, setQ]                       = React.useState('');
  const [grpFilter, setGrpFilter]       = React.useState('');
  const [showInactive, setShowInactive] = React.useState(false);
  const [busy, setBusy]                 = React.useState('');
  const [lookupTitles, setLookupTitles] = React.useState([]);
  const [users, setUsers]               = React.useState([]);
  const [userModal, setUserModal]       = React.useState(null);

  React.useEffect(() => {
    Promise.all([
      api.listAllOfficers(),
      api.getLookups('job_title'),
    ]).then(([data, t]) => {
      setOfficers(data); setLookupTitles(t); setLoading(false);
    }).catch(() => setLoading(false));
    apiFetch('/api/users.php').then(setUsers).catch(()=>{});
  }, []);

  // officer_id → บัญชีผู้ใช้ที่ผูกอยู่
  const userByOfficer = React.useMemo(() => {
    const m = {};
    users.forEach(u => { if (u.officer_id && (!m[u.officer_id] || u.active)) m[u.officer_id] = u; });
    return m;
  }, [users]);

  function handleSaved(saved) {
    setOfficers(prev => {
      const idx = prev.findIndex(o => o.id === saved.id);
      return idx >= 0 ? prev.map(o => o.id === saved.id ? saved : o) : [...prev, saved];
    });
    setModal(null);
  }

  async function doExport() {
    setExporting(true);
    try {
      const res = await fetch('api/officers_transfer.php');
      if (!res.ok) { const d = await res.json(); throw new Error(d.error||'ส่งออกล้มเหลว'); }
      const blob = await res.blob();
      const cd   = res.headers.get('Content-Disposition') || '';
      const name = (cd.match(/filename="([^"]+)"/) || [])[1] || 'officers.zip';
      const url  = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a); URL.revokeObjectURL(url);
    } catch(e) { alert(e.message); }
    finally { setExporting(false); }
  }

  async function toggleActive(o) {
    const newActive = o.active ? 0 : 1;
    setBusy(o.id);
    try {
      const saved = await api.updateOfficer(o.id, { active: newActive });
      setOfficers(prev => prev.map(x => x.id === o.id ? saved : x));
    } catch(e) { alert(e.message); }
    finally { setBusy(''); }
  }

  const filtered = officers.filter(o => {
    if (!showInactive && !o.active) return false;
    if (grpFilter && o.group_name !== grpFilter) return false;
    if (q) {
      const s = q.toLowerCase();
      return o.name.includes(q) || (o.job_title||'').includes(q) || (o.duty||'').includes(q) || (o.init||'').toLowerCase().includes(s);
    }
    return true;
  });

  const groups = [...new Set(officers.map(o=>o.group_name).filter(Boolean))];

  return (
    <div className="fade-in">
      <PageHead title="จัดการข้อมูลบุคลากร" sub="เพิ่ม แก้ไข และบริหารรายชื่อบุคลากร/ผู้รับผิดชอบสำนวน">
        <div className="vcenter" style={{gap:8}}>
          <button className="btn btn-outline" disabled={exporting} onClick={doExport}>
            <Icon name="download" style={{width:15,height:15}}/> {exporting ? 'กำลังส่งออก…' : 'ส่งออก ZIP'}
          </button>
          <button className="btn btn-outline" onClick={()=>setShowImport(true)}>
            <Icon name="upload" style={{width:15,height:15}}/> นำเข้า ZIP / CSV
          </button>
          <button className="btn btn-primary" onClick={()=>setModal(nextOfficer(officers))}>
            <Icon name="filePlus" style={{width:16,height:16}}/> เพิ่มบุคลากร
          </button>
        </div>
      </PageHead>

      {/* filter bar */}
      <div className="card" style={{marginBottom:16,padding:'12px 16px'}}>
        <div className="vcenter" style={{gap:10,flexWrap:'wrap'}}>
          <div style={{position:'relative',flex:'1 1 200px'}}>
            <Icon name="search" style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',width:16,height:16,color:'var(--ink-3)'}}/>
            <input className="input" style={{paddingLeft:34}} placeholder="ค้นหาชื่อ ตำแหน่ง ตัวย่อ…"
              value={q} onChange={e=>setQ(e.target.value)}/>
          </div>
          <select className="input" style={{flex:'0 0 220px'}} value={grpFilter} onChange={e=>setGrpFilter(e.target.value)}>
            <option value="">-- ทุกกลุ่มงาน --</option>
            {groups.map(g=><option key={g} value={g}>{g}</option>)}
          </select>
          <label className="vcenter" style={{gap:6,cursor:'pointer',fontSize:13}}>
            <input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>
            แสดงผู้ไม่ active
          </label>
        </div>
      </div>

      {loading
        ? <div className="muted" style={{padding:32,textAlign:'center'}}>กำลังโหลด…</div>
        : (
        <div className="card">
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{width:60}}>รหัส</th>
                  <th>ชื่อ-นามสกุล</th>
                  <th>ตำแหน่ง / หน้าที่</th>
                  <th>กลุ่มงาน</th>
                  <th style={{width:50}}>ย่อ</th>
                  <th style={{width:70}}>ภาระ</th>
                  <th style={{width:80}}>สถานะ</th>
                  <th style={{width:120}}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0
                  ? <tr><td colSpan={8} className="muted" style={{textAlign:'center',padding:24}}>ไม่พบข้อมูล</td></tr>
                  : filtered.map(o=>(
                  <tr key={o.id} style={!o.active ? {opacity:.5} : {}}>
                    <td><div className="code">{o.id}</div></td>
                    <td>
                      <div style={{fontWeight:500}}>{o.name}</div>
                    </td>
                    <td>
                      {o.duty
                        ? <>
                            <div style={{fontWeight:500,fontSize:13}}>{o.duty}</div>
                            <div className="tiny muted">{o.job_title}</div>
                          </>
                        : <div className="sm">{o.job_title}</div>
                      }
                    </td>
                    <td className="sm muted">{o.group_name}</td>
                    <td className="sm">{o.init}</td>
                    <td className="sm muted">{o.load} เรื่อง</td>
                    <td>
                      {o.active
                        ? <span className="badge badge-ok">ปฏิบัติงาน</span>
                        : <span className="badge badge-warn">ไม่ active</span>
                      }
                    </td>
                    <td>
                      <div className="vcenter" style={{gap:6}}>
                        {userByOfficer[o.id]
                          ? <span className="icon-btn" title={'มีบัญชีผู้ใช้แล้ว: ' + userByOfficer[o.id].username}
                              style={{color:'var(--ok)',cursor:'default'}}>
                              <Icon name="shieldCheck" style={{width:15,height:15}}/>
                            </span>
                          : <button className="icon-btn" title="สร้างบัญชีผู้ใช้" onClick={()=>setUserModal(o)}>
                              <Icon name="user" style={{width:15,height:15}}/>
                            </button>
                        }
                        <button className="icon-btn" title="แก้ไข" onClick={()=>setModal(o)}>
                          <Icon name="edit" style={{width:15,height:15}}/>
                        </button>
                        <button className="icon-btn" title={o.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          disabled={busy===o.id} onClick={()=>toggleActive(o)}>
                          <Icon name={o.active ? 'eyeOff' : 'eye'} style={{width:15,height:15}}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-pad tiny muted" style={{borderTop:'1px solid var(--border)'}}>
            แสดง {filtered.length} / {officers.length} รายการ
            {!showInactive && officers.some(o=>!o.active) && (
              <> · <button style={{background:'none',border:'none',color:'var(--maroon)',cursor:'pointer',padding:0,fontSize:'inherit'}} onClick={()=>setShowInactive(true)}>
                มีผู้ไม่ active {officers.filter(o=>!o.active).length} คน — คลิกเพื่อดู
              </button></>
            )}
          </div>
        </div>
      )}

      {modal && (
        <OfficerModal
          officer={modal}
          lookupTitles={lookupTitles}
          onSave={handleSaved}
          onClose={()=>setModal(null)}
        />
      )}

      {userModal && (
        <CreateUserForOfficerModal
          officer={userModal}
          roleLabels={roleLabels}
          onCreated={u => setUsers(prev => [...prev, u])}
          onClose={()=>setUserModal(null)}
        />
      )}

      {showPersonnel && (
        <PersonnelImportModal roleLabels={roleLabels} initialFile={showPersonnel instanceof File ? showPersonnel : null}
          onDone={() => {
            api.listAllOfficers().then(setOfficers).catch(()=>{});
            apiFetch('/api/users.php').then(setUsers).catch(()=>{});
          }}
          onClose={()=>setShowPersonnel(false)}/>
      )}

      {showImport && (
        <ImportModal
          onDone={() => {
            // โหลดรายการบุคลากรใหม่หลังนำเข้าสำเร็จ
            api.listAllOfficers().then(setOfficers).catch(()=>{});
          }}
          onClose={()=>setShowImport(false)}
          onCsv={f => { setShowImport(false); setShowPersonnel(f); }}
        />
      )}
    </div>
  );
}

Object.assign(window, { OfficerManagePage });
