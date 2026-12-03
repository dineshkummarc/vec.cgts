/* ============================================================
   admin-users.jsx — จัดการผู้ใช้งานระบบ
   ============================================================ */

const ROLE_BADGE = {
  officer:          'badge',
  clerk:            'badge',
  head_secretary:   'badge-ok',
  dir_legal:        'badge-info',
  dir_admin:        'badge-warn',
  secretary:        'badge-maroon',
  deputy_secretary: 'badge-maroon',
  admin:            'badge-danger',
};

const OVERLAY_STYLE = {
  position:'fixed', inset:0, background:'rgba(20,10,12,.55)',
  display:'flex', alignItems:'center', justifyContent:'center',
  zIndex:200, padding:24,
};
const BOX_STYLE_BASE = {
  background:'var(--surface)', borderRadius:12,
  boxShadow:'0 8px 40px rgba(0,0,0,.35)',
  display:'flex', flexDirection:'column',
  width:'100%', maxHeight:'90vh',
};

/* ---------- helper: select ที่รองรับค่าเดิมที่ไม่อยู่ใน list ---------- */
function LookupSelect({ value, items, placeholder, onChange, style }) {
  const inList = items.some(x => x.name === value);
  return (
    <select className="input" value={value || ''} onChange={e => onChange(e.target.value)} style={style}>
      <option value="">{placeholder || '— เลือก —'}</option>
      {!inList && value && <option value={value}>{value} (ค่าเดิม)</option>}
      {items.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
    </select>
  );
}

/* ---------- modal เพิ่ม / แก้ไข ---------- */
function UserModal({ user, officers, roleLabels, isAdmin, isDirLegal, onSave, onAvatarChange, onClose }) {
  // dir_legal มอบหมายได้เฉพาะ head_secretary; admin เห็นทุก role
  const allowedRoles = isDirLegal && !isAdmin
    ? ['officer', 'head_secretary']
    : ROLE_ORDER;
  const roleOpts = [
    { v: '', l: 'ไม่กำหนดบทบาท (ยึดตามกลุ่ม)' },
    ...allowedRoles.map(v => ({ v, l: roleLabel(v, roleLabels) }))
  ];
  const isNew = !user?.id;
  const [form, setForm] = useState(user ? { ...user, password:'' } : {
    username:'', display_name:'', role:'', extra_roles:[],
    officer_id:'', can_manage_users:false, active:true, password:''
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr]       = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef(null);

  /* autocomplete เชื่อมโยงบุคลากร */
  const initOfficerName = (() => {
    const o = (officers||[]).find(o => o.id === (user?.officer_id||''));
    return o ? o.name : '';
  })();
  const [officerQuery, setOfficerQuery] = useState(initOfficerName);
  const [officerOpen,  setOfficerOpen]  = useState(false);
  const officerBoxRef = useRef(null);
  useEffect(() => {
    const onDoc = e => { if (officerBoxRef.current && !officerBoxRef.current.contains(e.target)) setOfficerOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  /* เมื่อเลือกบุคลากร ให้ auto-fill display_name จากชื่อบุคลากร */
  const handleOfficerChange = (oid) => {
    set('officer_id', oid);
    if (oid) {
      const off = (officers||[]).find(o => o.id === oid);
      if (off) { set('display_name', off.name); setOfficerQuery(off.name); }
    } else {
      setOfficerQuery('');
    }
    setOfficerOpen(false);
  };

  const pickAvatar = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setErr('ไฟล์ภาพขนาดใหญ่เกิน 2 MB'); return; }
    setAvatarBusy(true); setErr('');
    try {
      const saved = await api.uploadAvatar(file, user.id);
      set('avatar_path', saved.avatar_path);
      onAvatarChange(saved);
    } catch(e) { setErr(e.message); }
    setAvatarBusy(false);
  };

  const removeAvatar = async () => {
    setAvatarBusy(true); setErr('');
    try {
      const saved = await api.removeAvatar(user.id);
      set('avatar_path', saved.avatar_path);
      onAvatarChange(saved);
    } catch(e) { setErr(e.message); }
    setAvatarBusy(false);
  };

  const submit = async e => {
    e.preventDefault();
    setSaving(true); setErr('');
    try {
      let saved;
      if (isNew) {
        saved = await apiFetch('/api/users.php', { method:'POST', body: JSON.stringify(form) });
      } else {
        const patch = { display_name:form.display_name, role:form.role,
                        extra_roles:(form.extra_roles || []).filter(r => r !== form.role),
                        officer_id:form.officer_id||null, active:form.active?1:0,
                        can_manage_users:form.can_manage_users?1:0 };
        saved = await apiFetch('/api/users.php?id='+user.id, { method:'PATCH', body: JSON.stringify(patch) });
      }
      onSave(saved, isNew);
    } catch(e) { setErr(e.message); }
    setSaving(false);
  };

  const linkedOfficer = (officers||[]).find(o => o.id === form.officer_id);

  return (
    <div style={OVERLAY_STYLE}>
      <div style={{...BOX_STYLE_BASE, maxWidth:480, overflow:'hidden'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'20px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,background:'var(--surface)',borderRadius:'var(--r-lg) var(--r-lg) 0 0'}}>
          <h3 style={{margin:0,fontSize:17}}>{isNew ? 'เพิ่มผู้ใช้ใหม่' : 'แก้ไขผู้ใช้'}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <form id="user-form" onSubmit={submit} style={{padding:'0 24px',display:'flex',flexDirection:'column',gap:14,overflowY:'auto',flex:1}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}

          {!isNew && (
            <div className="vcenter" style={{gap:16}}>
              <div style={{position:'relative',width:64,height:64,flexShrink:0}}>
                <Avatar user={form} size="lg" style={{width:64,height:64,fontSize:20}}/>
                {avatarBusy && <div style={{position:'absolute',inset:0,display:'grid',placeItems:'center',background:'rgba(0,0,0,.35)',borderRadius:'50%'}}><LoadingSpinner/></div>}
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{display:'none'}} onChange={pickAvatar}/>
                <button type="button" className="btn btn-outline btn-sm" onClick={()=>fileRef.current?.click()} disabled={avatarBusy}>
                  <Icon name="paperclip" style={{width:14,height:14}}/> เปลี่ยนภาพ
                </button>
                {form.avatar_path && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={removeAvatar} disabled={avatarBusy}>
                    <Icon name="x" style={{width:14,height:14}}/> ลบภาพ
                  </button>
                )}
                <span className="hint">JPG, PNG, WEBP ไม่เกิน 2 MB</span>
              </div>
            </div>
          )}

          <div className="field">
            <label>ชื่อผู้ใช้ <span className="req">*</span></label>
            <input className="input" value={form.username} onChange={e=>set('username',e.target.value)}
              disabled={!isNew && !isAdmin} required placeholder="a-z, 0-9, _"/>
          </div>

          {isNew && (
            <div className="field">
              <label>รหัสผ่าน <span className="req">*</span></label>
              <input className="input" type="password" value={form.password}
                onChange={e=>set('password',e.target.value)} required minLength={6} autoComplete="new-password"/>
              <span className="hint">อย่างน้อย 6 ตัวอักษร</span>
            </div>
          )}

          <div className="field">
            <label>อีเมล (สำหรับรับการแจ้งเตือน)</label>
            <input className="input" type="email" value={form.email||''}
              onChange={e=>set('email',e.target.value)} placeholder="officer@example.com"/>
          </div>

          <div className="form-grid" style={{gridTemplateColumns:'1fr 1fr',gap:14}}>
            <div className="field">
              <label>บทบาท</label>
              <select className="input" value={form.role} onChange={e=>set('role',e.target.value)}>
                {roleOpts.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </div>
            <div className="field">
              <label>เชื่อมโยงกับบุคลากร</label>
              <div ref={officerBoxRef} style={{position:'relative'}}>
                <div className="vcenter" style={{gap:6}}>
                  <input className="input" style={{flex:1}}
                    placeholder="พิมพ์ชื่อบุคลากรเพื่อค้นหา…"
                    value={officerQuery}
                    onChange={e=>{ setOfficerQuery(e.target.value); setOfficerOpen(true); if(form.officer_id) set('officer_id',''); }}
                    onFocus={()=>setOfficerOpen(true)}/>
                  {form.officer_id && <button type="button" className="icon-btn" title="ล้าง" onClick={()=>handleOfficerChange('')}><Icon name="x" style={{width:15,height:15}}/></button>}
                </div>
                {officerOpen && (() => {
                  const q = officerQuery.trim().toLowerCase();
                  const matches = (officers||[]).filter(o =>
                    !q || o.name.toLowerCase().includes(q) || (o.group||'').toLowerCase().includes(q) || (o.id||'').toLowerCase().includes(q)
                  ).slice(0, 40);
                  return (
                    <div className="card" style={{position:'absolute',top:'100%',left:0,right:0,marginTop:4,maxHeight:240,overflowY:'auto',zIndex:50,boxShadow:'0 8px 24px rgba(0,0,0,.18)'}}>
                      {matches.length === 0
                        ? <div className="faint sm" style={{padding:'10px 12px'}}>ไม่พบบุคลากร</div>
                        : matches.map(o=>(
                            <div key={o.id} onClick={()=>handleOfficerChange(o.id)}
                              style={{padding:'8px 12px',cursor:'pointer',borderBottom:'1px solid var(--line)',background:form.officer_id===o.id?'var(--surface-2)':'transparent'}}
                              onMouseEnter={e=>e.currentTarget.style.background='var(--surface-2)'}
                              onMouseLeave={e=>e.currentTarget.style.background=form.officer_id===o.id?'var(--surface-2)':'transparent'}>
                              <div style={{fontWeight:500,fontSize:13}}>{o.name}</div>
                              {(o.group || o.role) && <div className="faint tiny">{[o.role,o.group].filter(Boolean).join(' · ')}</div>}
                            </div>
                          ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>

          <div className="field">
            <label>บทบาทเพิ่มเติม <span className="faint" style={{fontWeight:400}}>— สำหรับผู้ที่มีหลายบทบาท (สลับบทบาทได้ที่เมนูผู้ใช้)</span></label>
            <div style={{display:'flex',flexWrap:'wrap',gap:'6px 14px'}}>
              {allowedRoles.filter(r => r !== form.role).map(r => {
                const on = (form.extra_roles || []).includes(r);
                return (
                  <label key={r} className="sm" style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
                    <input type="checkbox" checked={on}
                      onChange={e => set('extra_roles', e.target.checked
                        ? [...(form.extra_roles || []), r]
                        : (form.extra_roles || []).filter(x => x !== r))}/>
                    {roleLabel(r, roleLabels)}
                  </label>
                );
              })}
            </div>
            {(user?.leader_roles || []).length > 0 && (
              <span className="hint">ได้บทบาทจากการเป็นหัวหน้ากลุ่มด้วย: {user.leader_roles.map(l => `${roleLabel(l.role, roleLabels)} (${l.group})`).join(', ')} — แก้ไขที่หน้าจัดการกลุ่ม</span>
            )}
          </div>

          {linkedOfficer && (
            <div className="notice" style={{background:'var(--surface-2)',border:'1px solid var(--border)',borderRadius:8,padding:'8px 12px',fontSize:13}}>
              <Icon name="users" style={{width:14,height:14,color:'var(--maroon)',flexShrink:0}}/>
              <span className="muted">ชื่อแสดง ตำแหน่ง และกลุ่มงานดึงจากข้อมูลบุคลากรโดยอัตโนมัติ</span>
            </div>
          )}

          <div style={{display:'flex',gap:20,flexWrap:'wrap'}}>
            <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer'}}>
              <input type="checkbox" checked={!!form.can_manage_users}
                onChange={e=>set('can_manage_users',e.target.checked)}/>
              <span className="sm">สามารถจัดการผู้ใช้งาน</span>
            </label>
            {!isNew && (
              <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer'}}>
                <input type="checkbox" checked={!!form.active}
                  onChange={e=>set('active',e.target.checked)}/>
                <span className="sm">บัญชีใช้งานได้ (active)</span>
              </label>
            )}
          </div>

        </form>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
          <button type="submit" form="user-form" className="btn btn-primary" disabled={saving}>
            {saving ? <LoadingSpinner/> : isNew ? 'เพิ่มผู้ใช้' : 'บันทึก'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- modal รีเซ็ตรหัสผ่าน ---------- */
function ResetPassModal({ user, onClose }) {
  const [pass, setPass]   = useState('');
  const [done, setDone]   = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr]     = useState('');

  const submit = async e => {
    e.preventDefault();
    setSaving(true); setErr('');
    try {
      await apiFetch('/api/users.php?action=reset_pass&id='+user.id,
        { method:'POST', body: JSON.stringify({ password: pass }) });
      setDone(true);
    } catch(e) { setErr(e.message); }
    setSaving(false);
  };

  return (
    <div style={OVERLAY_STYLE}>
      <div style={{...BOX_STYLE_BASE, maxWidth:400, overflow:'hidden'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'20px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,background:'var(--surface)',borderRadius:'var(--r-lg) var(--r-lg) 0 0'}}>
          <h3 style={{margin:0,fontSize:17}}>รีเซ็ตรหัสผ่าน</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div style={{padding:'0 24px',overflowY:'auto',flex:1,display:'flex',flexDirection:'column',gap:14,paddingTop:16}}>
          {done ? (
            <div className="notice notice-ok"><Icon name="checkCircle"/>
              <div>รีเซ็ตรหัสผ่านของ <b>{user.display_name}</b> สำเร็จแล้ว</div>
            </div>
          ) : (
            <form id="reset-form" onSubmit={submit} style={{display:'flex',flexDirection:'column',gap:14}}>
              <p className="sm muted" style={{margin:0}}>ตั้งรหัสผ่านใหม่สำหรับ <b>{user.display_name}</b> ({user.username})</p>
              {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
              <div className="field">
                <label>รหัสผ่านใหม่ <span className="req">*</span></label>
                <input className="input" type="password" value={pass} onChange={e=>setPass(e.target.value)}
                  required minLength={6} autoComplete="new-password" autoFocus/>
                <span className="hint">อย่างน้อย 6 ตัวอักษร</span>
              </div>
            </form>
          )}
        </div>
        <div className="modal-f">
          {done
            ? <button type="button" className="btn btn-primary" onClick={onClose}>ปิด</button>
            : <>
                <button type="button" className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
                <button type="submit" form="reset-form" className="btn btn-primary" disabled={saving}>
                  {saving ? <LoadingSpinner/> : 'รีเซ็ตรหัสผ่าน'}
                </button>
              </>}
        </div>
      </div>
    </div>
  );
}

/* ---------- รีเซ็ตรหัสผ่านหลายคน + พิมพ์ ---------- */
function genPassword(len = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, n => chars[n % chars.length]).join('');
}

function printCredentials(rows) {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const w = window.open('', '_blank');
  if (!w) { alert('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต pop-up'); return; }
  const now = new Date().toLocaleString('th-TH');
  const loginUrl = location.origin + (window.__APP_BASE__ || '/');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>รหัสผ่านผู้ใช้งาน</title>
<style>
  body{font-family:'Sarabun','TH Sarabun New',sans-serif;margin:24px;color:#000}
  h2{margin:0 0 4px} .sub{color:#555;margin-bottom:16px;font-size:13px}
  .slip{border:1px dashed #888;padding:12px 16px;margin-bottom:10px;page-break-inside:avoid}
  .slip .name{font-weight:700;font-size:16px;margin-bottom:6px}
  .slip table td{padding:2px 12px 2px 0;font-size:15px}
  .mono{font-family:Consolas,monospace;font-size:16px;font-weight:700}
  .note{font-size:12px;color:#555;margin-top:6px}
  @media print{body{margin:10mm}}
</style></head><body>
<h2>ข้อมูลบัญชีผู้ใช้งาน — ระบบบริหารงานนิติการ</h2>
<div class="sub">รีเซ็ตรหัสผ่านเมื่อ ${esc(now)} · ${rows.length} บัญชี</div>
${rows.map(r => `<div class="slip"><div class="name">${esc(r.display_name)}</div>
<table><tr><td>ชื่อผู้ใช้</td><td class="mono">${esc(r.username)}</td></tr>
<tr><td>รหัสผ่าน</td><td class="mono">${esc(r.password)}</td></tr></table>
<div class="note">เข้าระบบที่ ${esc(loginUrl)} · กรุณาเปลี่ยนรหัสผ่านหลังเข้าสู่ระบบครั้งแรก</div></div>`).join('')}
<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}

function BulkResetPassModal({ users, onClose }) {
  const [mode, setMode]       = useState('random'); // random | same
  const [pass, setPass]       = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState(null); // [{...user, password, ok, error}]
  const [err, setErr]         = useState('');

  const submit = async e => {
    e.preventDefault();
    if (mode === 'same' && pass.length < 6) { setErr('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'); return; }
    setErr(''); setRunning(true); setProgress(0);
    const out = [];
    for (const u of users) {
      const password = mode === 'same' ? pass : genPassword();
      try {
        await apiFetch('/api/users.php?action=reset_pass&id='+u.id,
          { method:'POST', body: JSON.stringify({ password }) });
        out.push({ ...u, password, ok:true });
      } catch(ex) { out.push({ ...u, password:'', ok:false, error: ex.message }); }
      setProgress(out.length);
    }
    setResults(out); setRunning(false);
  };

  const okRows = (results || []).filter(r => r.ok);
  const allOk  = results && okRows.length === results.length;

  return (
    <div style={OVERLAY_STYLE}>
      <div style={{...BOX_STYLE_BASE, maxWidth:560, overflow:'hidden'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'20px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,background:'var(--surface)',borderRadius:'var(--r-lg) var(--r-lg) 0 0'}}>
          <h3 style={{margin:0,fontSize:17}}>รีเซ็ตรหัสผ่าน {users.length} บัญชี</h3>
          {!running && <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>}
        </div>
        <div style={{padding:'16px 24px',overflowY:'auto',flex:1,display:'flex',flexDirection:'column',gap:14}}>
          {results ? (
            <>
              <div className={'notice ' + (allOk ? 'notice-ok' : 'notice-err')}>
                <Icon name={allOk ? 'checkCircle' : 'alert'}/>
                <div>รีเซ็ตสำเร็จ {okRows.length} จาก {results.length} บัญชี — กรุณาพิมพ์หรือจดรหัสผ่านไว้ก่อนปิดหน้าต่างนี้</div>
              </div>
              <table className="tbl">
                <thead><tr><th>ผู้ใช้</th><th>ชื่อผู้ใช้</th><th>รหัสผ่านใหม่</th></tr></thead>
                <tbody>
                  {results.map(r => (
                    <tr key={r.id}>
                      <td>{r.display_name}</td>
                      <td>{r.username}</td>
                      <td>
                        {r.ok
                          ? <span style={{fontFamily:'monospace',fontWeight:600}}>{r.password}</span>
                          : <span style={{color:'var(--danger)'}}>{r.error}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <form id="bulk-reset-form" onSubmit={submit} style={{display:'flex',flexDirection:'column',gap:14}}>
              <p className="sm muted" style={{margin:0}}>
                {users.slice(0,5).map(u=>u.display_name).join(', ')}{users.length > 5 ? ` และอีก ${users.length-5} คน` : ''}
              </p>
              {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
              <label className="vcenter" style={{gap:8}}>
                <input type="radio" checked={mode==='random'} onChange={()=>setMode('random')} disabled={running}/>
                สุ่มรหัสผ่านใหม่ให้แต่ละบัญชี (8 ตัวอักษร)
              </label>
              <label className="vcenter" style={{gap:8}}>
                <input type="radio" checked={mode==='same'} onChange={()=>setMode('same')} disabled={running}/>
                ใช้รหัสผ่านเดียวกันทุกบัญชี
              </label>
              {mode === 'same' && (
                <div className="field">
                  <label>รหัสผ่านใหม่ <span className="req">*</span></label>
                  <input className="input" type="text" value={pass} onChange={e=>setPass(e.target.value)}
                    autoComplete="new-password" autoFocus disabled={running}/>
                  <span className="hint">อย่างน้อย 6 ตัวอักษร</span>
                </div>
              )}
              {running && <div className="sm muted">กำลังรีเซ็ต… {progress}/{users.length}</div>}
            </form>
          )}
        </div>
        <div className="modal-f">
          {results
            ? <>
                {okRows.length > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={() => printCredentials(okRows)}>
                    พิมพ์ชื่อผู้ใช้และรหัสผ่าน
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={onClose}>ปิด</button>
              </>
            : <>
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={running}>ยกเลิก</button>
                <button type="submit" form="bulk-reset-form" className="btn btn-primary" disabled={running}>
                  {running ? <LoadingSpinner/> : 'รีเซ็ตรหัสผ่าน'}
                </button>
              </>}
        </div>
      </div>
    </div>
  );
}

/* ---------- หน้าหลัก ---------- */
/* ---------- นำเข้าผู้ใช้จาก CSV ---------- */
const USER_CSV_COLUMNS = ['username','password','display_name','role','officer_id','email','can_manage_users','must_change_password'];

function downloadUserCsvTemplate() {
  const rows = [
    USER_CSV_COLUMNS.join(','),
    'somchai.j,,,officer,o2,,0,1',
    'new.user,,นายตัวอย่าง ทดสอบ,clerk,,new.user@example.com,0,1',
  ];
  const blob = new Blob(['﻿' + rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'users-template.csv';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

function ImportUsersCsvModal({ roleLabels, onImported, onClose }) {
  const [file, setFile]       = useState(null);
  const [defPass, setDefPass] = useState('password@2026');
  const [updExisting, setUpdExisting] = useState(false);
  const [busy, setBusy]       = useState(false);
  const [err, setErr]         = useState('');
  const [result, setResult]   = useState(null); // {dry_run, summary, rows}

  const run = async (dryRun) => {
    if (!file) { setErr('กรุณาเลือกไฟล์ CSV'); return; }
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('default_password', defPass);
      if (dryRun) fd.append('dry_run', '1');
      if (updExisting) fd.append('update_existing', '1');
      const res = await apiFetch('/api/users.php?action=import_csv', { method:'POST', body: fd });
      setResult(res);
      if (!dryRun) onImported();
    } catch (e) { setErr(e.message || 'นำเข้าไม่สำเร็จ'); }
    setBusy(false);
  };

  const ST = { create:['badge-ok','สร้าง'], update:['badge-info','อัปเดต'], skip:['badge','ข้าม'], error:['badge-danger','ผิดพลาด'] };
  const actionable = result ? result.summary.create + result.summary.update : 0;
  const done = result && !result.dry_run;

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:760}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter">
            <Icon name="upload" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>นำเข้าผู้ใช้จากไฟล์ CSV</h3>
          </div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          {!done && <>
            <div className="sm muted" style={{lineHeight:1.7}}>
              คอลัมน์: <code>{USER_CSV_COLUMNS.join(', ')}</code> — ต้องมี <b>username</b> ·
              ใส่ <b>officer_id</b> เพื่อผูกกับบุคลากร (ชื่อ ตำแหน่ง กลุ่มงาน ดึงให้อัตโนมัติ) ·
              คอลัมน์อื่น (เช่น officer_name) จะถูกละไว้
              <div><button type="button" className="btn btn-outline btn-sm" style={{marginTop:6}} onClick={downloadUserCsvTemplate}>
                <Icon name="download" style={{width:14,height:14}}/> ดาวน์โหลดไฟล์ตัวอย่าง
              </button></div>
            </div>
            <label className="lbl">ไฟล์ CSV (UTF-8 หรือ Excel ภาษาไทย)
              <input className="input" type="file" accept=".csv,text/csv" onChange={e=>{ setFile(e.target.files[0]||null); setResult(null); }}/>
            </label>
            <label className="lbl">รหัสผ่านเริ่มต้น (ใช้เมื่อแถวไม่ได้ระบุ password)
              <input className="input" value={defPass} onChange={e=>{ setDefPass(e.target.value); setResult(null); }}/>
              <span className="tiny muted">ผู้ใช้ที่นำเข้าจะถูกบังคับให้เปลี่ยนรหัสผ่านเมื่อเข้าใช้ครั้งแรก (เว้นแต่ระบุ must_change_password = 0)</span>
            </label>
            <label className="vcenter sm" style={{gap:8,cursor:'pointer',alignItems:'flex-start'}}>
              <input type="checkbox" checked={updExisting} style={{marginTop:3}} onChange={e=>{ setUpdExisting(e.target.checked); setResult(null); }}/>
              <span>อัปเดตบัญชีที่มีอยู่แล้ว — ตั้งรหัสผ่านใหม่ บังคับเปลี่ยนรหัส และผูกบุคลากร/บทบาทตามไฟล์
                <span className="tiny muted" style={{display:'block'}}>ถ้าไม่เลือก username ที่มีอยู่แล้วจะถูกข้าม</span></span>
            </label>
          </>}
          {result && <>
            <div className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
              <b className="sm">{result.dry_run ? 'ผลการตรวจสอบ:' : 'นำเข้าเสร็จสิ้น:'}</b>
              <span className="badge badge-ok">{result.dry_run ? 'จะสร้าง' : 'สร้างแล้ว'} {result.summary.create}</span>
              {result.summary.update > 0 && <span className="badge badge-info">{result.dry_run ? 'จะอัปเดต' : 'อัปเดตแล้ว'} {result.summary.update}</span>}
              <span className="badge">ข้าม {result.summary.skip}</span>
              <span className="badge badge-danger">ผิดพลาด {result.summary.error}</span>
            </div>
            {result.must_change_supported === false && (
              <div className="notice notice-warn"><Icon name="alert"/><span>ฐานข้อมูลยังไม่มีคอลัมน์ must_change_password — กรุณารัน db/add_must_change_password.sql ก่อน มิฉะนั้นระบบจะไม่บังคับเปลี่ยนรหัสผ่าน</span></div>
            )}
            <div className="table-wrap" style={{maxHeight:320,overflow:'auto',border:'1px solid var(--line)',borderRadius:8}}>
              <table className="tbl">
                <thead><tr><th style={{width:50}}>แถว</th><th>username</th><th>ชื่อ</th><th>บทบาท</th><th>บุคลากร</th><th>ผล</th></tr></thead>
                <tbody>
                  {result.rows.map(r => (
                    <tr key={r.line}>
                      <td className="tnum muted">{r.line}</td>
                      <td className="tnum">{r.username}</td>
                      <td className="sm">{r.display_name}</td>
                      <td className="sm">{r.role ? roleLabel(r.role, roleLabels) : '—'}</td>
                      <td className="sm">{r.officer_id || '—'}</td>
                      <td className="sm"><span className={'badge ' + ST[r.status][0]}>{ST[r.status][1]}</span> <span className="tiny muted">{r.message}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>}
        </div>
        <div className="modal-f">
          {done
            ? <button className="btn btn-primary" onClick={onClose}>ปิด</button>
            : <>
                <button className="btn btn-outline" onClick={onClose}>ยกเลิก</button>
                <button className="btn btn-outline" disabled={busy || !file} onClick={()=>run(true)}>ตรวจสอบไฟล์</button>
                <button className="btn btn-primary" disabled={busy || !result || actionable === 0} onClick={()=>run(false)}>
                  {busy ? 'กำลังดำเนินการ…' : `นำเข้า ${result ? actionable : ''} บัญชี`}
                </button>
              </>}
        </div>
      </div>
    </div>
  );
}

/* ---------- Admin: ความปลอดภัยของผู้ใช้ (ระงับเซสชันระยะไกล / รีเซ็ต 2FA) ---------- */
function UserSecurityAdminModal({ user, onChanged, onClose }) {
  const [st, setSt]     = useState(null);
  const [err, setErr]   = useState('');
  const [msg, setMsg]   = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = () => api.securityStatus(user.id).then(setSt).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);

  const run = async (fn) => {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); onChanged && onChanged(); } catch (e) { setErr(e.message || 'เกิดข้อผิดพลาด'); }
    setBusy(false);
  };
  const revokeAll = () => {
    if (!confirm(`บังคับให้ ${user.display_name} ออกจากระบบทุกอุปกรณ์ทันที?`)) return;
    run(async () => { const r = await api.securityPost('revoke_all', { user_id: user.id }); setMsg(`ระงับ ${r.revoked} เซสชันแล้ว`); load(); });
  };
  const revokeOne = async (s) => {
    setBusyId(s.id);
    await run(async () => { const r = await api.securityPost('revoke', { id: s.id, user_id: user.id }); setSt(x => ({ ...x, sessions: r.sessions })); });
    setBusyId(null);
  };
  const reset2fa = () => {
    if (!confirm(`ปิดการยืนยันตัวตน 2 ขั้นตอนของ ${user.display_name}?\n\nใช้เมื่อผู้ใช้ทำโทรศัพท์หาย — ผู้ใช้จะถูกออกจากระบบทุกอุปกรณ์ และต้องตั้งค่า 2FA ใหม่`)) return;
    run(async () => { await api.securityPost('2fa_reset', { user_id: user.id }); setMsg('ปิด 2FA และระงับเซสชันทั้งหมดแล้ว'); load(); });
  };

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:620}} onClick={e => e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="shieldCheck" style={{width:20,height:20,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>ความปลอดภัย — {user.display_name}</h3></div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:18}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          {msg && <div className="notice notice-ok"><Icon name="checkCircle"/><div>{msg}</div></div>}
          {!st && !err && <LoadingSpinner/>}
          {st && <>
            <section>
              <div className="vcenter between" style={{marginBottom:8}}>
                <h4 style={{fontSize:15,margin:0}}>ยืนยันตัวตน 2 ขั้นตอน</h4>
                {st.totp_enabled ? <span className="badge badge-ok">เปิดใช้งาน · รหัสสำรองเหลือ {st.recovery_left}</span> : <span className="badge">ปิดอยู่</span>}
              </div>
              {st.totp_enabled
                ? <button className="btn btn-outline btn-sm" disabled={busy} onClick={reset2fa} style={{color:'var(--danger)'}}>รีเซ็ต 2FA (ผู้ใช้ทำโทรศัพท์หาย)</button>
                : <div className="faint sm">ผู้ใช้เปิดใช้ได้เองที่เมนู "ความปลอดภัยบัญชี"</div>}
            </section>
            <section>
              <div className="vcenter between" style={{marginBottom:8}}>
                <h4 style={{fontSize:15,margin:0}}>อุปกรณ์ที่เข้าสู่ระบบ ({st.sessions.length})</h4>
                {st.sessions.length > 0 && (
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={revokeAll}>
                    <Icon name="logout" style={{width:14,height:14}}/> ระงับทุกเซสชัน
                  </button>
                )}
              </div>
              <SessionList sessions={st.sessions.map(s => ({ ...s, current: false }))} onRevoke={revokeOne} busyId={busyId}/>
              <div className="faint tiny" style={{marginTop:10}}>
                การระงับมีผลทันที ผู้ใช้จะถูกออกจากระบบในการใช้งานครั้งถัดไป · หากต้องการห้ามเข้าสู่ระบบอีก ให้ "ปิดใช้งาน" บัญชี หรือรีเซ็ตรหัสผ่าน
              </div>
            </section>
          </>}
        </div>
      </div>
    </div>
  );
}

function UserManagementPage({ currentUser, officers, roleLabels }) {
  const roleOpts = [
    ...ROLE_ORDER.map(v => ({ v, l: roleLabel(v, roleLabels) })),
    { v: '__null__', l: 'ไม่กำหนดบทบาท' }
  ];
  const [users, setUsers]           = useState([]);
  const [loading, setLoading]       = useState(true);
  const [loadErr, setLoadErr]       = useState('');
  const [modal, setModal]       = useState(null); // null | {type:'edit'|'add'|'reset'|'impersonate'|'deactivate', user?}
  const [search, setSearch]     = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterGroup, setFilterGroup] = useState('');

  const load = () => {
    setLoading(true);
    setLoadErr('');
    apiFetch('/api/users.php')
      .then(setUsers)
      .catch(e => { console.error(e); setLoadErr(e.message || 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ'); })
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const handleSave = (saved, isNew) => {
    setUsers(us => isNew ? [...us, saved] : us.map(u => u.id === saved.id ? saved : u));
    setModal(null);
  };

  const handleAvatarChange = (saved) => {
    setUsers(us => us.map(u => u.id === saved.id ? { ...u, ...saved } : u));
  };

  const handleImpersonate = async (u) => {
    setModal({ type: 'impersonate', user: u });
  };

  const doImpersonate = async (u) => {
    try {
      await api.impersonate(u.id);
      window.location.reload();
    } catch(e) { alert(e.message); }
  };

  const deactivate = async (u) => {
    setModal({ type: 'deactivate', user: u });
  };

  const doDeactivate = async (u) => {
    try {
      await apiFetch('/api/users.php?id='+u.id, { method:'DELETE' });
      setUsers(us => us.map(x => x.id === u.id ? {...x, active:0} : x));
      setModal(null);
    } catch(e) { alert(e.message); }
  };

  const reactivate = async (u) => {
    try {
      const updated = await apiFetch('/api/users.php?id='+u.id,
        { method:'PATCH', body: JSON.stringify({ active: 1 }) });
      setUsers(us => us.map(x => x.id === u.id ? updated : x));
    } catch(e) { alert(e.message); }
  };

  const [showInactive, setShowInactive] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const toggleSel = id => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // กลุ่มที่ผู้ใช้สังกัด (รองรับหลายกลุ่ม)
  const userGroups = (u) => (u.groups && u.groups.length ? u.groups : (u.group_name ? [u.group_name] : []));
  // รายชื่อกลุ่มที่สังกัด (distinct จาก users — ครอบคลุมทุกกลุ่มที่สังกัด)
  const groupOpts = [...new Set(users.flatMap(userGroups).filter(Boolean))]
    .sort((a,b)=>a.localeCompare(b,'th'));

  const filtered = users.filter(u => {
    if (filterRole === '__null__' && u.role) return false;
    if (filterRole && filterRole !== '__null__' && u.role !== filterRole) return false;
    const grps = userGroups(u);
    if (filterGroup === '__none__' && grps.length) return false;
    if (filterGroup && filterGroup !== '__none__' && !grps.includes(filterGroup)) return false;
    if (search) {
      const q = search.toLowerCase();
      return u.username.toLowerCase().includes(q) || u.display_name.toLowerCase().includes(q);
    }
    return true;
  });
  const activeUsers   = filtered.filter(u => u.active);
  const inactiveUsers = filtered.filter(u => !u.active);

  const canReset = u => !(u.role === 'admin' && currentUser.role !== 'admin');
  const selectedUsers = users.filter(u => selected.has(u.id));

  const UserRow = ({ u }) => (
    <tr key={u.id}>
      <td style={{width:36}}>
        {canReset(u) && <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleSel(u.id)}/>}
      </td>
      <td>
        <div className="vcenter" style={{gap:10}}>
          <Avatar user={{...u, init: u.init || u.username[0].toUpperCase()}} size="sm"/>
          <div>
            <div style={{fontWeight:600}}>{u.display_name}</div>
            <div className="faint tiny">{u.username}</div>
          </div>
        </div>
      </td>
      <td>
        {u.role
          ? <span className={'badge ' + (ROLE_BADGE[u.role]||'badge')}>{roleLabel(u.role, roleLabels)}</span>
          : <span className="badge" style={{color:'var(--ink-3)'}}>
              ไม่กำหนดบทบาท
              {u.group_role && <span style={{color:'var(--ink-2)',marginLeft:4}}>({roleLabel(u.group_role, roleLabels)})</span>}
            </span>
        }
        {[...(u.extra_roles || []), ...(u.leader_roles || []).map(l => l.role)]
          .filter((r, i, a) => r && r !== u.role && a.indexOf(r) === i)
          .map(r => <span key={r} className={'badge ' + (ROLE_BADGE[r]||'badge')} style={{marginLeft:4,opacity:.85}} title="บทบาทเพิ่มเติม">+ {roleLabel(r, roleLabels)}</span>)}
      </td>
      <td>
        <div className="vcenter" style={{gap:4,flexWrap:'wrap'}}>
          {u.can_manage_users ? <span className="badge badge-info"><Icon name="shieldCheck" style={{width:11,height:11}}/> จัดการผู้ใช้</span> : null}
          {Number(u.totp_enabled) ? <span className="badge badge-ok" title="เปิดใช้การยืนยันตัวตน 2 ขั้นตอน"><Icon name="lock" style={{width:11,height:11}}/> 2FA</span> : null}
          {Number(u.active_sessions) > 0 ? <span className="badge" title="จำนวนอุปกรณ์ที่เข้าสู่ระบบอยู่"><Icon name="monitor" style={{width:11,height:11}}/> {u.active_sessions}</span> : null}
          {!u.can_manage_users && !Number(u.totp_enabled) && !Number(u.active_sessions) && <span className="faint tiny">—</span>}
        </div>
      </td>
      <td>
        <div className="vcenter" style={{gap:6,justifyContent:'flex-end'}}>
          {currentUser.role === 'admin' && u.id !== currentUser.id && u.role !== 'admin' && u.active && (
            <button className="icon-btn" title="สวมสิทธิ์ผู้ใช้คนนี้"
              onClick={() => handleImpersonate(u)}
              style={{color:'var(--maroon)'}}>
              <Icon name="eye" style={{width:15,height:15}}/>
            </button>
          )}
          <button className="icon-btn" title="แก้ไข"
            onClick={() => setModal({type:'edit', user:u})}>
            <Icon name="edit" style={{width:15,height:15}}/>
          </button>
          {currentUser.role === 'admin' && u.id !== currentUser.id && (
            <button className="icon-btn" title="ความปลอดภัย: ระงับเซสชัน / รีเซ็ต 2FA"
              onClick={() => setModal({type:'security', user:u})}>
              <Icon name="shieldCheck" style={{width:15,height:15}}/>
            </button>
          )}
          <button className="icon-btn" title="รีเซ็ตรหัสผ่าน"
            onClick={() => setModal({type:'reset', user:u})}>
            <Icon name="lock" style={{width:15,height:15}}/>
          </button>
          {u.id !== currentUser.id && (
            u.active
              ? <button className="icon-btn" title="ปิดใช้งาน"
                  onClick={() => deactivate(u)} style={{color:'var(--danger)'}}>
                  <Icon name="x" style={{width:15,height:15}}/>
                </button>
              : <button className="icon-btn" title="เปิดใช้งานอีกครั้ง"
                  onClick={() => reactivate(u)} style={{color:'var(--ok)'}}>
                  <Icon name="checkCircle" style={{width:15,height:15}}/>
                </button>
          )}
        </div>
      </td>
    </tr>
  );

  const UsersTable = ({ rows, emptyText }) => {
    const selectable = rows.filter(canReset);
    const allSel = selectable.length > 0 && selectable.every(u => selected.has(u.id));
    const toggleAll = () => setSelected(prev => {
      const n = new Set(prev);
      selectable.forEach(u => allSel ? n.delete(u.id) : n.add(u.id));
      return n;
    });
    return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th style={{width:36}}><input type="checkbox" checked={allSel} onChange={toggleAll} title="เลือกทั้งหมด"/></th>
            <th>ผู้ใช้</th>
            <th>บทบาท</th>
            <th>สิทธิ์พิเศษ</th>
            <th style={{width:120}}></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0
            ? <tr><td colSpan={5} style={{textAlign:'center',padding:32,color:'var(--ink-3)'}}>{emptyText}</td></tr>
            : rows.map(u => <UserRow key={u.id} u={u}/>)}
        </tbody>
      </table>
    </div>
    );
  };

  return (
    <div className="fade-in">
      <PageHead title="จัดการผู้ใช้งาน" sub="เพิ่ม แก้ไข ปิดใช้งาน และรีเซ็ตรหัสผ่านบัญชีทั้งหมด">
        <button className="btn btn-outline" onClick={() => setModal({type:'importCsv'})} style={{marginRight:8}}>
          <Icon name="upload" style={{width:15,height:15}}/> นำเข้า CSV
        </button>
        <button className="btn btn-primary" onClick={() => setModal({type:'add'})}>
          <Icon name="plus" style={{width:16,height:16}}/> เพิ่มผู้ใช้
        </button>
      </PageHead>

      {loadErr && (
        <div className="notice notice-err" style={{marginBottom:16}}>
          <Icon name="alert"/>
          <div>โหลดรายชื่อผู้ใช้ไม่สำเร็จ: {loadErr}
            <button className="btn btn-outline btn-sm" style={{marginLeft:10}} onClick={load}>ลองใหม่</button>
          </div>
        </div>
      )}

      {/* filter bar */}
      <div className="vcenter" style={{gap:10,marginBottom:16,flexWrap:'wrap'}}>
        <input className="input" style={{maxWidth:260}} placeholder="ค้นหาชื่อ / username…"
          value={search} onChange={e=>setSearch(e.target.value)}/>
        <select className="input" style={{maxWidth:200}} value={filterRole} onChange={e=>setFilterRole(e.target.value)}>
          <option value="">ทุกบทบาท</option>
          {roleOpts.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}
        </select>
        <select className="input" style={{maxWidth:220}} value={filterGroup} onChange={e=>setFilterGroup(e.target.value)}>
          <option value="">ทุกกลุ่ม</option>
          {groupOpts.map(g=><option key={g} value={g}>{g}</option>)}
          <option value="__none__">— ไม่สังกัดกลุ่ม —</option>
        </select>
        <span className="faint sm">{activeUsers.length} บัญชีที่ใช้งาน</span>
        {selected.size > 0 && (
          <div className="vcenter" style={{gap:8,marginLeft:'auto'}}>
            <span className="sm">เลือก {selected.size} บัญชี</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>ล้างที่เลือก</button>
            <button className="btn btn-primary btn-sm" onClick={() => setModal({type:'bulkReset'})}>
              <Icon name="lock" style={{width:14,height:14}}/> รีเซ็ตรหัสผ่านที่เลือก
            </button>
          </div>
        )}
      </div>

      {/* ตารางผู้ใช้ที่ใช้งานได้ */}
      <div className="card">
        {loading
          ? <div style={{padding:40,textAlign:'center'}}><LoadingSpinner/></div>
          : <UsersTable rows={activeUsers} emptyText="ไม่พบผู้ใช้"/>}
      </div>

      {/* ส่วนผู้ใช้ที่ปิดใช้งานแล้ว */}
      {!loading && (
        <div style={{marginTop:16}}>
          <button
            className="btn btn-ghost btn-sm vcenter"
            style={{gap:6,color:'var(--ink-3)',fontSize:13}}
            onClick={() => setShowInactive(v => !v)}
          >
            <Icon name={showInactive ? 'chevronDown' : 'chevronRight'} style={{width:14,height:14}}/>
            บัญชีที่ปิดใช้งานแล้ว ({inactiveUsers.length})
          </button>
          {showInactive && (
            <div className="card" style={{marginTop:8,opacity:0.75}}>
              <UsersTable rows={inactiveUsers} emptyText="ไม่มีบัญชีที่ปิดใช้งาน"/>
            </div>
          )}
        </div>
      )}

      {modal?.type === 'add' && (
        <UserModal officers={officers} roleLabels={roleLabels} isAdmin={currentUser?.role==='admin'}
          isDirLegal={currentUser?.role==='dir_legal'}
          onSave={handleSave} onClose={() => setModal(null)}/>
      )}
      {modal?.type === 'edit' && (
        <UserModal user={modal.user} officers={officers} roleLabels={roleLabels} isAdmin={currentUser?.role==='admin'}
          isDirLegal={currentUser?.role==='dir_legal'}
          onSave={handleSave} onAvatarChange={handleAvatarChange} onClose={() => setModal(null)}/>
      )}
      {modal?.type === 'bulkReset' && (
        <BulkResetPassModal users={selectedUsers}
          onClose={() => { setModal(null); setSelected(new Set()); }}/>
      )}
      {modal?.type === 'security' && (
        <UserSecurityAdminModal user={modal.user} onChanged={load} onClose={() => setModal(null)}/>
      )}
      {modal?.type === 'importCsv' && (
        <ImportUsersCsvModal roleLabels={roleLabels} onImported={load} onClose={() => setModal(null)}/>
      )}
      {modal?.type === 'reset' && (
        <ResetPassModal user={modal.user} onClose={() => setModal(null)}/>
      )}

      {modal?.type === 'impersonate' && (() => { const u = modal.user; return (
        <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:300,padding:24}}>
          <div style={{background:'var(--surface)',borderRadius:14,boxShadow:'0 8px 40px rgba(0,0,0,.35)',width:'100%',maxWidth:400,padding:'28px 28px 24px'}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:14,textAlign:'center'}}>
              <div style={{width:56,height:56,borderRadius:'50%',background:'color-mix(in srgb,var(--maroon) 12%,transparent)',display:'grid',placeItems:'center'}}>
                <Icon name="eye" style={{width:26,height:26,color:'var(--maroon)'}}/>
              </div>
              <div>
                <div style={{fontWeight:700,fontSize:17,marginBottom:6}}>สวมสิทธิ์ผู้ใช้</div>
                <div className="muted" style={{fontSize:13,lineHeight:1.6}}>
                  ระบบจะเข้าสู่การใช้งานในมุมมองของ<br/>
                  <b style={{color:'var(--ink)'}}>{u.display_name}</b>
                  <span className="faint"> ({u.username})</span><br/>
                  ทันที — คลิก <b>คืนสิทธิ์ Admin</b> ที่แถบด้านบนเพื่อออก
                </div>
              </div>
              <div style={{display:'flex',gap:10,marginTop:4}}>
                <button className="btn btn-ghost" onClick={()=>setModal(null)}>ยกเลิก</button>
                <button className="btn btn-primary" style={{background:'var(--maroon)'}}
                  onClick={()=>doImpersonate(u)}>
                  <Icon name="eye" style={{width:14,height:14}}/> สวมสิทธิ์เลย
                </button>
              </div>
            </div>
          </div>
        </div>
      ); })()}

      {modal?.type === 'deactivate' && (() => { const u = modal.user; return (
        <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:300,padding:24}}>
          <div style={{background:'var(--surface)',borderRadius:14,boxShadow:'0 8px 40px rgba(0,0,0,.35)',width:'100%',maxWidth:400,padding:'28px 28px 24px'}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:14,textAlign:'center'}}>
              <div style={{width:56,height:56,borderRadius:'50%',background:'var(--danger-bg,#fef2f2)',display:'grid',placeItems:'center'}}>
                <Icon name="x" style={{width:26,height:26,color:'var(--danger,#dc2626)'}}/>
              </div>
              <div>
                <div style={{fontWeight:700,fontSize:17,marginBottom:6}}>ปิดใช้งานบัญชี</div>
                <div className="muted" style={{fontSize:13,lineHeight:1.6}}>
                  ต้องการปิดใช้งานบัญชีของ<br/>
                  <b style={{color:'var(--ink)'}}>{u.display_name}</b>
                  <span className="faint"> ({u.username})</span><br/>
                  บัญชีจะไม่สามารถเข้าสู่ระบบได้จนกว่าจะเปิดใช้งานอีกครั้ง
                </div>
              </div>
              <div style={{display:'flex',gap:10,marginTop:4}}>
                <button className="btn btn-ghost" onClick={()=>setModal(null)}>ยกเลิก</button>
                <button className="btn btn-primary" style={{background:'var(--danger,#dc2626)'}}
                  onClick={()=>doDeactivate(u)}>
                  <Icon name="x" style={{width:14,height:14}}/> ปิดใช้งาน
                </button>
              </div>
            </div>
          </div>
        </div>
      ); })()}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// AuditLogPage — บันทึกการใช้งานระบบ (admin / head_secretary)
// ════════════════════════════════════════════════════════════
const AUDIT_ACTION_LABELS = {
  login:'เข้าสู่ระบบ', logout:'ออกจากระบบ', switch_role:'สลับบทบาท',
  impersonate_start:'เริ่มสวมสิทธิ์ผู้ใช้', impersonate_end:'เลิกสวมสิทธิ์ผู้ใช้',
  profile_update:'แก้ไขโปรไฟล์', avatar_update:'เปลี่ยนรูปโปรไฟล์', avatar_remove:'ลบรูปโปรไฟล์',
  session_revoke:'ระงับเซสชัน', session_revoke_others:'ระงับเซสชันอื่น', session_revoke_all:'ระงับเซสชันทั้งหมด', session_limit:'จำกัดจำนวนเซสชัน',
  view_case:'เปิดดูสำนวน', create_case:'สร้างเรื่องใหม่', update_case:'แก้ไขสำนวน', delete_case:'ลบเรื่อง',
  case_closed:'ปิดเรื่อง', case_reopen:'เปิดเรื่องใหม่', case_sla_override:'กำหนด SLA เฉพาะเรื่อง',
  upload_file:'อัปโหลดไฟล์', file_download:'ดาวน์โหลดไฟล์', event_create:'เพิ่มขั้นตอน', event_update:'แก้ไขขั้นตอน', event_file_upload:'แนบไฟล์ในขั้นตอน',
  propose_case:'เสนอมอบหมายเรื่อง', approve_proposal:'อนุมัติข้อเสนอ', init_tasks:'สร้างงานของสำนวน', complete_task:'ส่งงานเสร็จ',
  update_review_note:'บันทึกความเห็น', forward_report_up:'เสนอรายงานขึ้น',
  lawyer_report_draft:'ร่างรายงาน (นิติกร)', lawyer_report_send:'ส่งรายงาน (นิติกร)', lawyer_return:'ส่งคืน (นิติกร)',
  clerk_report_draft:'ร่างรายงาน (ธุรการ)', clerk_report_send:'ส่งรายงาน (ธุรการ)', clerk_forward_up:'เสนอขึ้น (ธุรการ)',
  hs_send_letter:'ส่งหนังสือ (หัวหน้าธุรการ)', hs_archive:'จัดเก็บเรื่อง', hs_reopen:'เรียกเรื่องกลับ',
  delegate_head_secretary:'มอบหมายผู้ทำแทนหัวหน้าธุรการ',
  user_create:'สร้างผู้ใช้', user_update:'แก้ไขผู้ใช้', user_deactivate:'ปิดใช้งานผู้ใช้', user_reset_pass:'รีเซ็ตรหัสผ่าน', user_import_csv:'นำเข้าผู้ใช้ (CSV)',
  officer_create:'เพิ่มบุคลากร', officer_update:'แก้ไขบุคลากร', officer_deactivate:'ปิดใช้งานบุคลากร', officer_import:'นำเข้าบุคลากร', officer_export:'ส่งออกบุคลากร', personnel_import:'นำเข้าข้อมูลบุคลากร',
  lookup_create:'เพิ่มรายการอ้างอิง', lookup_update:'แก้ไขรายการอ้างอิง', lookup_delete:'ลบรายการอ้างอิง', lookup_import:'นำเข้ารายการอ้างอิง', lookup_export:'ส่งออกรายการอ้างอิง',
  role_label_update:'แก้ไขชื่อบทบาท', sla_update:'แก้ไข SLA', sla_step_update:'แก้ไขขั้นตอน SLA', update_settings:'แก้ไขการตั้งค่าระบบ', schema_apply:'ปรับโครงสร้างฐานข้อมูล',
  backup:'สำรองข้อมูล', restore:'กู้คืนข้อมูล',
  cal_create:'เพิ่มกิจกรรมปฏิทิน', cal_update:'แก้ไขกิจกรรมปฏิทิน', cal_delete:'ลบกิจกรรมปฏิทิน', cal_sync_sla:'ซิงก์ปฏิทินกับ SLA',
  circular_create:'สร้างหนังสือเวียน', circular_view:'เปิดดูหนังสือเวียน', circular_delete:'ลบหนังสือเวียน',
  testdata_delete_case:'ลบเรื่องทดสอบ', testdata_reset_main_seq:'รีเซ็ตเลขรับหลัก', testdata_reset_group_seq:'รีเซ็ตเลขรับกลุ่ม',
  ai_chat:'ใช้ผู้ช่วย AI (แชท)', ai_form_assist:'ใช้ AI ช่วยกรอกฟอร์ม',
  ai_provider_create:'เพิ่มการเชื่อมต่อ AI', ai_provider_update:'แก้ไขการเชื่อมต่อ AI', ai_provider_delete:'ลบการเชื่อมต่อ AI',
  ai_provider_test:'ทดสอบการเชื่อมต่อ AI', ai_provider_ping:'ตรวจสอบการเชื่อมต่อ AI',
  audit_log_view:'เปิดดูบันทึกการใช้งาน', audit_log_export:'ส่งออกบันทึกการใช้งาน',
};
const AUDIT_GROUP_LABELS = {
  group_:'จัดการกลุ่ม', ai_provider_:'ตั้งค่า AI', user_:'จัดการผู้ใช้', officer_:'จัดการบุคลากร',
  lookup_:'รายการอ้างอิง', cal_:'ปฏิทิน', session_:'เซสชัน', testdata_:'ข้อมูลทดสอบ',
};
function auditActionLabel(a) {
  if (AUDIT_ACTION_LABELS[a]) return AUDIT_ACTION_LABELS[a];
  const pre = Object.keys(AUDIT_GROUP_LABELS).find(p => a && a.startsWith(p));
  return pre ? `${AUDIT_GROUP_LABELS[pre]} (${a.slice(pre.length).replace(/_/g,' ')})` : a;
}
function auditTone(a) {
  if (/delete|deactivate|revoke|restore|reset|impersonate|testdata/.test(a)) return 'var(--danger)';
  if (/^(create|user_create|officer_create)|_create$|import/.test(a)) return 'var(--ok, #2e7d32)';
  if (/^view_|_view$|download|export/.test(a)) return 'var(--muted, #888)';
  return 'var(--ink, inherit)';
}
function auditDateTime(ts) {
  if (!ts) return '—';
  const [d, t] = String(ts).split(' ');
  return <span className="tnum">{thDate(d)} <span className="faint">{(t || '').slice(0,8)}</span></span>;
}

function AuditLogPage({ role, openCase }) {
  const today = new Date();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const weekAgo = new Date(today.getTime() - 6*86400000);
  const blank = { from: iso(weekAgo), to: iso(today), user_id: '', action: '', q: '' };
  const [draft, setDraft]   = useState(blank);
  const [filter, setFilter] = useState(blank);
  const [page, setPage]     = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [data, setData]     = useState(null);
  const [meta, setMeta]     = useState({ actions: [], users: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState('');
  const [openRow, setOpenRow] = useState(null);
  const roleLabels = window.__ROLE_LABELS__ || {};

  useEffect(() => { api.getAuditLogMeta().then(setMeta).catch(()=>{}); }, []);

  const cleanParams = (f) => Object.fromEntries(Object.entries(f).filter(([,v]) => v !== '' && v != null));

  useEffect(() => {
    let alive = true;
    setLoading(true); setError('');
    api.getAuditLog({ ...cleanParams(filter), page, per_page: perPage })
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setError(e.message || 'โหลดข้อมูลไม่สำเร็จ'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [filter, page, perPage]);

  const apply = (e) => { e && e.preventDefault(); setPage(1); setFilter({ ...draft }); };
  const reset = () => { setDraft(blank); setFilter(blank); setPage(1); };
  const setD = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const quickRange = (days) => {
    const f = { ...draft, from: days == null ? '' : iso(new Date(today.getTime() - (days-1)*86400000)), to: days == null ? '' : iso(today) };
    setDraft(f); setFilter(f); setPage(1);
  };

  const exportCsv = () => {
    const base = (window.__APP_BASE__ || '').replace(/\/$/, '');
    const qs = new URLSearchParams({ ...cleanParams(filter), export: 'csv' }).toString();
    window.location.href = `${base}/api/audit_log.php?${qs}`;
  };

  // กลุ่ม action ที่ขึ้นต้นเหมือนกัน → ตัวเลือก "ทั้งหมด" (เช่น ai_provider_*)
  const actionOptions = useMemo(() => {
    const list = meta.actions || [];
    const groups = Object.keys(AUDIT_GROUP_LABELS).filter(p => list.filter(a => a.action.startsWith(p)).length > 1);
    return { list, groups };
  }, [meta]);

  const rows = data?.rows || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;
  const first = total ? (data.page - 1) * data.per_page + 1 : 0;
  const last  = Math.min(total, (data?.page || 1) * (data?.per_page || perPage));

  return (
    <div className="fade-in">
      <PageHead title="บันทึกการใช้งาน (Audit log)" sub="ตรวจสอบการดำเนินการของผู้ใช้ในระบบ — ทุกการเปิดดูหน้านี้ถูกบันทึกไว้ด้วย">
        <button className="btn btn-outline btn-sm" onClick={exportCsv} disabled={!total}><Icon name="download"/> ส่งออก CSV</button>
      </PageHead>

      <form className="card" onSubmit={apply} style={{padding:16, marginBottom:14, display:'flex', flexDirection:'column', gap:12}}>
        <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:10}}>
          <label className="sm">ตั้งแต่วันที่
            <input className="input" type="date" value={draft.from} onChange={e=>setD('from', e.target.value)}/>
          </label>
          <label className="sm">ถึงวันที่
            <input className="input" type="date" value={draft.to} onChange={e=>setD('to', e.target.value)}/>
          </label>
          <label className="sm">ผู้ใช้
            <select className="input" value={draft.user_id} onChange={e=>setD('user_id', e.target.value)}>
              <option value="">ทุกคน</option>
              <option value="none">ไม่ระบุผู้ใช้ (ระบบ/สาธารณะ)</option>
              {(meta.users || []).map(u => <option key={u.id} value={u.id}>{u.display_name || u.username} ({u.username})</option>)}
            </select>
          </label>
          <label className="sm">การดำเนินการ
            <select className="input" value={draft.action} onChange={e=>setD('action', e.target.value)}>
              <option value="">ทุกประเภท</option>
              {actionOptions.groups.length > 0 && (
                <optgroup label="กลุ่ม">
                  {actionOptions.groups.map(p => <option key={p} value={p + '*'}>{AUDIT_GROUP_LABELS[p]} — ทั้งหมด</option>)}
                </optgroup>
              )}
              <optgroup label="รายการ">
                {actionOptions.list.map(a => <option key={a.action} value={a.action}>{auditActionLabel(a.action)} ({Number(a.n).toLocaleString('th-TH')})</option>)}
              </optgroup>
            </select>
          </label>
          <label className="sm" style={{gridColumn:'span 2'}}>ค้นหา (เลขสำนวน / รายละเอียด / ชื่อ / IP)
            <input className="input" value={draft.q} onChange={e=>setD('q', e.target.value)} placeholder="เช่น เลขรับ, ชื่อผู้ใช้, 192.168…"/>
          </label>
        </div>
        <div className="between" style={{flexWrap:'wrap', gap:8}}>
          <div className="vcenter" style={{gap:6, flexWrap:'wrap'}}>
            <span className="sm muted">ช่วงเวลา:</span>
            <button type="button" className="chip" onClick={()=>quickRange(1)}>วันนี้</button>
            <button type="button" className="chip" onClick={()=>quickRange(7)}>7 วัน</button>
            <button type="button" className="chip" onClick={()=>quickRange(30)}>30 วัน</button>
            <button type="button" className="chip" onClick={()=>quickRange(null)}>ทั้งหมด</button>
          </div>
          <div className="vcenter" style={{gap:8}}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>ล้างตัวกรอง</button>
            <button type="submit" className="btn btn-primary btn-sm"><Icon name="search"/> ค้นหา</button>
          </div>
        </div>
      </form>

      {error && <div className="notice notice-err" style={{marginBottom:12}}><Icon name="alert"/><div>{error}</div></div>}

      <div className="card" style={{padding:0, overflow:'hidden'}}>
        <div className="between" style={{padding:'10px 16px', borderBottom:'1px solid var(--line)'}}>
          <span className="sm muted tnum">
            {loading ? 'กำลังโหลด…' : total ? `แสดง ${first.toLocaleString('th-TH')}–${last.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} รายการ` : 'ไม่พบรายการ'}
          </span>
          <label className="sm muted vcenter" style={{gap:6}}>แถวต่อหน้า
            <select className="input" style={{width:80, padding:'4px 8px'}} value={perPage} onChange={e=>{ setPerPage(Number(e.target.value)); setPage(1); }}>
              {[25,50,100,200].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <div style={{overflowX:'auto'}}>
          <table className="tbl">
            <thead><tr>
              <th style={{whiteSpace:'nowrap'}}>วันเวลา</th><th>ผู้ใช้</th><th>การดำเนินการ</th><th>เป้าหมาย</th><th>รายละเอียด</th><th>IP</th>
            </tr></thead>
            <tbody>
              {rows.map(r => {
                const long = r.detail && r.detail.length > 120;
                const expanded = openRow === r.id;
                return (
                  <tr key={r.id}>
                    <td style={{whiteSpace:'nowrap'}} className="sm">{auditDateTime(r.created_at)}</td>
                    <td className="sm">
                      {r.user_id
                        ? <><div>{r.display_name || ('user#' + r.user_id)}</div><div className="tiny faint">{r.username}{r.role ? ' · ' + roleLabel(r.role, roleLabels) : ''}</div></>
                        : <span className="faint">ระบบ/สาธารณะ</span>}
                    </td>
                    <td className="sm">
                      <div style={{color: auditTone(r.action), fontWeight:500}}>{auditActionLabel(r.action)}</div>
                      <div className="tiny faint" style={{fontFamily:'monospace'}}>{r.action}</div>
                    </td>
                    <td className="sm" style={{whiteSpace:'nowrap'}}>
                      {!r.target_id ? <span className="faint">—</span>
                        : r.is_case && openCase
                          ? <a href="#" onClick={e=>{ e.preventDefault(); openCase(r.target_id); }} title="เปิดสำนวน">{r.target_id}</a>
                          : <span className="tnum">{r.target_id}</span>}
                    </td>
                    <td className="sm" style={{maxWidth:420, wordBreak:'break-word'}}>
                      {r.detail
                        ? <>{long && !expanded ? r.detail.slice(0,120) + '…' : r.detail}
                            {long && <button type="button" className="btn btn-ghost btn-sm" style={{padding:'0 6px', marginLeft:4}} onClick={()=>setOpenRow(expanded ? null : r.id)}>{expanded ? 'ย่อ' : 'ดูทั้งหมด'}</button>}</>
                        : <span className="faint">—</span>}
                    </td>
                    <td className="tiny faint tnum" style={{whiteSpace:'nowrap'}}>{r.ip || '—'}</td>
                  </tr>
                );
              })}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={6} style={{textAlign:'center', padding:28}} className="muted">ไม่พบบันทึกตามเงื่อนไขที่เลือก</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="vcenter" style={{justifyContent:'center', gap:6, padding:12, borderTop:'1px solid var(--line)'}}>
            <button className="btn btn-ghost btn-sm" disabled={page <= 1 || loading} onClick={()=>setPage(1)}>หน้าแรก</button>
            <button className="btn btn-ghost btn-sm" disabled={page <= 1 || loading} onClick={()=>setPage(p => p - 1)}><Icon name="chevL"/> ก่อนหน้า</button>
            <span className="sm tnum" style={{padding:'0 8px'}}>หน้า {data.page} / {pages}</span>
            <button className="btn btn-ghost btn-sm" disabled={page >= pages || loading} onClick={()=>setPage(p => p + 1)}>ถัดไป <Icon name="chevR"/></button>
            <button className="btn btn-ghost btn-sm" disabled={page >= pages || loading} onClick={()=>setPage(pages)}>หน้าสุดท้าย</button>
          </div>
        )}
      </div>
    </div>
  );
}


Object.assign(window, { LookupSelect, UserManagementPage, genPassword, printCredentials, AuditLogPage, auditActionLabel });
