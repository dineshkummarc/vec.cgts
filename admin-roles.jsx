/* ============================================================
   admin-roles.jsx — จัดการชื่อบทบาทผู้ใช้งาน
   เข้าถึงได้โดย: admin เท่านั้น
   ============================================================ */

function RoleLabelsPage({ roleLabels, onUpdate }) {
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState({});
  const [flash,  setFlash]  = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    const d = {};
    ROLE_ORDER.forEach(r => { d[r] = roleLabel(r, roleLabels); });
    setDrafts(d);
  }, [roleLabels]);

  function isDirty(role) {
    return (drafts[role] || '') !== roleLabel(role, roleLabels);
  }

  async function save(role) {
    const label = (drafts[role] || '').trim();
    if (!label) { setErrMsg('ชื่อบทบาทต้องไม่ว่างเปล่า'); return; }
    setSaving(s => ({ ...s, [role]: true }));
    setErrMsg('');
    try {
      await api.saveRoleLabel({ role, label });
      onUpdate({ ...roleLabels, [role]: label });
      showFlash('บันทึกชื่อบทบาท "' + label + '" เรียบร้อย');
    } catch(e) { setErrMsg(e.message); }
    setSaving(s => ({ ...s, [role]: false }));
  }

  function showFlash(msg) {
    setFlash(msg);
    setTimeout(() => setFlash(''), 3500);
  }

  const ROLE_DESC = {
    officer:          'เจ้าหน้าที่ปฏิบัติงาน รับเรื่อง และดำเนินการสำนวน',
    dir_legal:        'ผู้อำนวยการกลุ่มนิติการ กำกับดูแลงานสอบสวน',
    dir_legal2:       'ผู้อำนวยการกลุ่ม (สิทธิ์เท่า dir_legal) — กลุ่มที่ดูแลกำหนดจากหัวหน้ากลุ่ม',
    dir_legal3:       'ผู้อำนวยการกลุ่ม (สิทธิ์เท่า dir_legal) — กลุ่มที่ดูแลกำหนดจากหัวหน้ากลุ่ม',
    dir_admin:        'ผู้อำนวยการ' + officeName() + ' ติดตามภาพรวมสำนัก',
    secretary:        'เลขาธิการ สอศ.',
    deputy_secretary: 'รองเลขาธิการ สอศ.',
    admin:            'ผู้ดูแลระบบ มีสิทธิ์เต็มในทุกส่วนของระบบ',
  };

  return (
    <div className="fade-in">
      <PageHead title="จัดการชื่อบทบาท" sub="กำหนดชื่อที่แสดงสำหรับแต่ละบทบาทผู้ใช้งานในระบบ"/>

      {errMsg && (
        <div className="notice notice-err" style={{marginBottom:16}}>
          <Icon name="alert"/><div>{errMsg}</div>
        </div>
      )}
      {flash && (
        <div className="notice notice-ok" style={{marginBottom:16}}>
          <Icon name="checkCircle"/><div>{flash}</div>
        </div>
      )}

      <div className="notice notice-info" style={{marginBottom:20}}>
        <Icon name="info"/>
        <div>
          ชื่อบทบาทที่แก้ไขจะแสดงใน <b>ส่วนหัว, แถบด้านข้าง, ตารางผู้ใช้</b> และ <b>แบบฟอร์มต่าง ๆ</b> ทั่วทั้งระบบ
          ผู้ใช้ที่ล็อกอินอยู่จะเห็นชื่อใหม่ทันทีหลังบันทึก
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{width:220}}>ค่าในระบบ (role)</th>
                <th>ชื่อที่แสดง</th>
                <th style={{width:90,textAlign:'center'}}></th>
              </tr>
            </thead>
            <tbody>
              {ROLE_ORDER.map(role => {
                const dirty = isDirty(role);
                const busy  = !!saving[role];
                return (
                  <tr key={role}>
                    <td>
                      <code style={{
                        background:'var(--surface-2)',padding:'3px 9px',
                        borderRadius:4,fontSize:12,display:'inline-block',
                        border:'1px solid var(--line)',fontFamily:'monospace',
                      }}>{role}</code>
                      <div className="faint tiny" style={{marginTop:4}}>{ROLE_DESC[role]}</div>
                    </td>
                    <td>
                      <input type="text" className="input"
                        style={{padding:'6px 10px',fontSize:14,width:'100%',maxWidth:360}}
                        value={drafts[role] || ''}
                        onChange={e => setDrafts(d => ({...d, [role]: e.target.value}))}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(role); } }}/>
                    </td>
                    <td style={{textAlign:'center'}}>
                      <button className="btn btn-sm"
                        style={{
                          background: dirty && !busy ? 'var(--maroon)' : 'var(--line)',
                          color:      dirty && !busy ? '#fff' : 'var(--ink-3)',
                          transition: 'all .18s', minWidth:68,
                        }}
                        disabled={!dirty || busy}
                        onClick={() => save(role)}>
                        {busy ? '…' : 'บันทึก'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- SystemSettingsPage — ตั้งค่าระบบ (admin) ---------------- */
/* ---------------- โครงสร้างฐานข้อมูล (migration) ---------------- */
function SchemaMigrationCard() {
  const [st, setSt]       = React.useState(null);
  const [err, setErr]     = React.useState('');
  const [busy, setBusy]   = React.useState(false);
  const [log, setLog]     = React.useState(null);
  const [showAll, setShowAll] = React.useState(false);

  const check = () => {
    setErr('');
    return api.getSchemaStatus().then(setSt).catch(e => setErr(e.message || 'ตรวจสอบไม่สำเร็จ'));
  };
  React.useEffect(() => { check(); }, []);

  const apply = async () => {
    if (!confirm('ปรับโครงสร้างฐานข้อมูลให้ตรงกับเวอร์ชันปัจจุบัน?\n\nระบบจะสร้างตาราง/เพิ่มคอลัมน์ที่ขาดเท่านั้น (ไม่ลบข้อมูล)\nแนะนำให้สำรองข้อมูลก่อน')) return;
    setBusy(true); setErr(''); setLog(null);
    try {
      const r = await api.applySchema();
      setLog(r.log); setSt(r.status);
    } catch (e) { setErr(e.message || 'ปรับโครงสร้างไม่สำเร็จ'); }
    setBusy(false);
  };

  const needs = st && (!st.up_to_date || !st.version_match);
  const problemTables = st ? st.tables.filter(t => !t.exists || t.missing_columns.length) : [];

  return (
    <div className="card card-pad" style={{maxWidth:720,marginTop:16}}>
      <div className="vcenter between" style={{marginBottom:12}}>
        <div className="vcenter" style={{gap:8}}>
          <Icon name="database" style={{width:18,height:18,color:'var(--maroon)'}}/>
          <h3 style={{fontSize:15,margin:0}}>โครงสร้างฐานข้อมูล (Migration)</h3>
        </div>
        {st && (needs
          ? <span className="badge badge-warn">ต้องอัปเดต</span>
          : <span className="badge badge-ok">เป็นปัจจุบัน</span>)}
      </div>

      {err && <div className="notice notice-err" style={{marginBottom:12}}><Icon name="alert"/><div>{err}</div></div>}
      {!st && !err && <LoadingSpinner/>}

      {st && <>
        <table className="tbl" style={{marginBottom:12}}><tbody>
          <tr><td className="muted" style={{width:200}}>ฐานข้อมูล</td><td className="tnum">{st.database} · {st.server_version}</td></tr>
          <tr><td className="muted">เวอร์ชันโครงสร้างในระบบ</td><td className="tnum">{st.code_version}</td></tr>
          <tr><td className="muted">เวอร์ชันในฐานข้อมูล</td><td className="tnum">{st.db_version || <span className="faint">ยังไม่เคยบันทึก</span>}
            {!st.version_match && <span className="badge badge-warn" style={{marginLeft:8}}>ไม่ตรง</span>}</td></tr>
          <tr><td className="muted">ตารางตาม schema.sql</td><td>{st.tables.length} ตาราง
            {st.missing_tables > 0 && <span className="badge badge-danger" style={{marginLeft:8}}>ขาด {st.missing_tables} ตาราง</span>}
            {st.missing_columns > 0 && <span className="badge badge-danger" style={{marginLeft:8}}>ขาด {st.missing_columns} คอลัมน์</span>}</td></tr>
        </tbody></table>

        {problemTables.length > 0 && (
          <div className="notice notice-warn" style={{marginBottom:12}}>
            <Icon name="alert"/>
            <div>
              <b>รายการที่ต้องเพิ่ม</b>
              <ul style={{margin:'6px 0 0 18px',padding:0}}>
                {problemTables.map(t => (
                  <li key={t.name} className="sm">
                    <code>{t.name}</code>{!t.exists ? ' — ยังไม่มีตาราง' : ': ' + t.missing_columns.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {st.up_to_date && !st.version_match && (
          <div className="faint sm" style={{marginBottom:12}}>โครงสร้างตารางครบแล้ว แต่ยังไม่ได้รัน data migration ของเวอร์ชันนี้ ({st.data_migrations.join(', ')})</div>
        )}

        {log && (
          <div style={{background:'#1a1a1a',color:'#e5e5e5',borderRadius:8,padding:'12px 14px',fontFamily:'monospace',fontSize:12.5,lineHeight:1.7,marginBottom:12,maxHeight:260,overflow:'auto'}}>
            {log.length === 0 && <div>ไม่มีอะไรต้องเปลี่ยน</div>}
            {log.map((l, i) => <div key={i} style={{color: l.ok ? '#4ade80' : '#f87171'}}>{l.ok ? '✓' : '✗'} {l.msg}</div>)}
          </div>
        )}

        <div className="vcenter between" style={{flexWrap:'wrap',gap:8}}>
          <button className="btn btn-ghost btn-sm" onClick={()=>setShowAll(v=>!v)}>
            {showAll ? 'ซ่อนรายการตาราง' : 'ดูรายการตารางทั้งหมด'}
          </button>
          <div className="vcenter" style={{gap:8}}>
            <button className="btn btn-outline" disabled={busy} onClick={check}>
              <Icon name="refresh" style={{width:15,height:15}}/> ตรวจสอบอีกครั้ง
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={apply}>
              <Icon name="database" style={{width:15,height:15}}/> {busy ? 'กำลังปรับโครงสร้าง…' : 'อัปเดตโครงสร้างฐานข้อมูล'}
            </button>
          </div>
        </div>

        {showAll && (
          <div className="table-wrap" style={{marginTop:12,maxHeight:320,overflow:'auto',border:'1px solid var(--line)',borderRadius:8}}>
            <table className="tbl">
              <thead><tr><th>ตาราง</th><th style={{width:90}}>คอลัมน์</th><th>สถานะ</th></tr></thead>
              <tbody>
                {st.tables.map(t => (
                  <tr key={t.name}>
                    <td className="tnum">{t.name}</td>
                    <td className="tnum muted">{t.columns}</td>
                    <td className="sm">{!t.exists
                      ? <span className="badge badge-danger">ยังไม่มี</span>
                      : t.missing_columns.length
                        ? <span className="badge badge-warn">ขาด {t.missing_columns.join(', ')}</span>
                        : <span className="badge badge-ok">ครบ</span>}</td>
                  </tr>
                ))}
                {st.extra_tables.map(n => (
                  <tr key={'x'+n}><td className="tnum faint">{n}</td><td></td><td className="tiny faint">ไม่มีใน schema.sql (ไม่แตะต้อง)</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="faint tiny" style={{marginTop:10}}>
          ระบบตรวจและอัปเดตให้อัตโนมัติเมื่อมีเวอร์ชันใหม่ · เพิ่มได้อย่างเดียว ไม่ลบตาราง/คอลัมน์หรือเปลี่ยนชนิดข้อมูลเดิม · แนะนำให้สำรองข้อมูลก่อนอัปเดต
        </div>
      </>}
    </div>
  );
}

const SETTINGS_TABS = [
  { id: 'general',  label: 'ทั่วไป',             icon: 'home' },
  { id: 'security', label: 'ความปลอดภัย',        icon: 'shieldCheck' },
  { id: 'upload',   label: 'ไฟล์อัปโหลด',        icon: 'upload' },
  { id: 'case',     label: 'รหัสสำนวน / เลขรับ', icon: 'hash' },
  { id: 'database', label: 'ฐานข้อมูล',          icon: 'database' },
  { id: 'ai',       label: 'ผู้ช่วย AI',          icon: 'sparkle' },
];

function SystemSettingsPage() {
  const [settings, setSettings] = React.useState(null);
  const [prefix,   setPrefix]   = React.useState('');
  const [nextSeq,  setNextSeq]  = React.useState('');
  const [office,   setOffice]   = React.useState('');
  const [maxSess,  setMaxSess]  = React.useState('3');
  const [maxUp,    setMaxUp]    = React.useState('20');
  const [preview,  setPreview]  = React.useState('');
  const [saving,   setSaving]   = React.useState(false);
  const [msg,      setMsg]      = React.useState('');
  const [tab,      setTab]      = React.useState(() => { try { return localStorage.getItem('settings_tab') || 'general'; } catch (_) { return 'general'; } });
  const pickTab = (t) => { setTab(t); setMsg(''); try { localStorage.setItem('settings_tab', t); } catch (_) {} };

  const loadPreview = () => api.getNextCaseId().then(r=>setPreview(r.next_case_id||'')).catch(()=>{});

  React.useEffect(() => {
    api.getSettings().then(s => {
      setSettings(s);
      setPrefix(s.case_id_prefix || 'CMP');
      setNextSeq(s.case_id_next_seq || '');
      setOffice(s.office_name || officeName());
      setMaxSess(s.max_sessions || '3');
      setMaxUp(s.max_upload_mb || '20');
    }).catch(() => {});
    loadPreview();
  }, []);

  const save = async () => {
    setSaving(true); setMsg('');
    try {
      const payload = { case_id_prefix: prefix.trim() || 'CMP' };
      if (nextSeq.trim()) payload.case_id_next_seq = nextSeq.trim();
      if (String(maxSess) !== String(settings.max_sessions || '3')) payload.max_sessions = Number(maxSess) || 3;
      if (String(maxUp) !== String(settings.max_upload_mb || '20')) payload.max_upload_mb = Number(maxUp) || 20;
      const officeChanged = office.trim() && office.trim() !== officeName();
      if (officeChanged) payload.office_name = office.trim();
      const s = await api.saveSettings(payload);
      if (officeChanged) { window.location.reload(); return; }   // โหลดใหม่ให้ชื่อหน่วยงาน/ชื่อบทบาทอัปเดตทุกหน้า
      setSettings(s);
      setPrefix(s.case_id_prefix || 'CMP');
      setNextSeq(s.case_id_next_seq || '');
      setMaxSess(s.max_sessions || '3');
      setMaxUp(s.max_upload_mb || '20');
      if (s.upload_limits && window.__APP_SETTINGS__) window.__APP_SETTINGS__.max_upload_bytes = s.upload_limits.effective_bytes;
      await loadPreview();
      setMsg('บันทึกแล้ว');
    } catch(e) { setMsg('เกิดข้อผิดพลาด: ' + e.message); }
    setSaving(false);
  };

  if (!settings) return <LoadingSpinner/>;

  return (
    <div className="fade-in">
      <PageHead title="ตั้งค่าระบบ" sub="การตั้งค่าทั่วไปสำหรับผู้ดูแลระบบ"/>
      <div className="tabs" style={{marginBottom:18,maxWidth:820,flexWrap:'wrap'}}>
        {SETTINGS_TABS.map(t => (
          <button key={t.id} className={'tab' + (tab === t.id ? ' active' : '')} onClick={() => pickTab(t.id)}>
            <span className="vcenter" style={{gap:7}}><Icon name={t.icon} style={{width:15,height:15}}/>{t.label}</span>
          </button>
        ))}
      </div>
      {tab === 'ai' ? <div style={{maxWidth:980}}><AiSettingsPage embedded/></div>
       : tab === 'database' ? <div style={{maxWidth:720}}><SchemaMigrationCard/></div> : (
      <div className="card card-pad" style={{maxWidth:720}}>
        {tab === 'general' && <>
        <h3 style={{fontSize:15,marginBottom:16}}>หน่วยงาน</h3>
        <div className="field">
          <label>ชื่อหน่วยงาน (สำนัก)</label>
          <input className="input" value={office} maxLength={100} placeholder="สำนักนิติการ"
            onChange={e=>setOffice(e.target.value)}/>
          <div className="faint tiny" style={{marginTop:4}}>
            แสดงในหัวข้อหน้าภาพรวมและชื่อบทบาท ผอ.สำนัก — เมื่อบันทึก ระบบจะแทนชื่อเดิมในชื่อบทบาท ชื่อบัญชี และหมายเหตุขั้นตอน SLA ให้ด้วย
          </div>
        </div>
        </>}
        {tab === 'security' && <>
        <h3 style={{fontSize:15,marginBottom:16}}>การลงชื่อเข้าใช้</h3>
        <div className="field">
          <label>จำนวนอุปกรณ์สูงสุดที่ลงชื่อเข้าใช้พร้อมกันได้ (ต่อผู้ใช้)</label>
          <div className="vcenter" style={{gap:8}}>
            <input className="input" style={{width:90,fontWeight:600}} type="number" min="1" max="20"
              value={maxSess} onChange={e=>setMaxSess(e.target.value.replace(/\D/g,'').slice(0,2))}/>
            <span className="faint sm">อุปกรณ์ (1–20, ค่าเริ่มต้น 3)</span>
          </div>
          <div className="faint tiny" style={{marginTop:4}}>
            ผู้ใช้กำหนดจำนวนของตัวเองให้น้อยกว่านี้ได้ที่เมนู "ความปลอดภัยบัญชี" · เมื่อเข้าสู่ระบบเกินจำนวน อุปกรณ์ที่ไม่ได้ใช้งานนานที่สุดจะถูกออกจากระบบ · การลดค่านี้มีผลกับเซสชันที่ใช้งานอยู่ทันที
          </div>
        </div>
        <div className="faint tiny" style={{marginTop:4}}>
          การยืนยันตัวตน 2 ขั้นตอน (2FA) ผู้ใช้แต่ละคนเลือกเปิดใช้เองได้ที่เมนู "ความปลอดภัยบัญชี" · ระงับเซสชันหรือรีเซ็ต 2FA ของผู้ใช้ได้ที่หน้า "จัดการผู้ใช้" (ปุ่มรูปโล่)
        </div>
        </>}
        {tab === 'upload' && <>
        <h3 style={{fontSize:15,marginBottom:16}}>ไฟล์อัปโหลด</h3>
        <div className="field">
          <label>ขนาดไฟล์อัปโหลดสูงสุด (ต่อไฟล์)</label>
          <div className="vcenter" style={{gap:8}}>
            <input className="input" style={{width:90,fontWeight:600}} type="number" min="1" max="500"
              value={maxUp} onChange={e=>setMaxUp(e.target.value.replace(/\D/g,'').slice(0,3))}/>
            <span className="faint sm">MB (1–500, ค่าเริ่มต้น 20)</span>
          </div>
          <div className="faint tiny" style={{marginTop:4}}>
            ใช้กับไฟล์แนบเรื่องร้องเรียน เอกสารในสำนวน และไฟล์ที่ประชาชนแนบผ่านหน้ายื่นเรื่อง
            {settings.upload_limits && <> · เซิร์ฟเวอร์ (PHP) รับได้สูงสุด <b>{settings.upload_limits.server_cap_label}</b> — มีผลจริง <b>{settings.upload_limits.effective_label}</b></>}
          </div>
          {settings.upload_limits && settings.upload_limits.server_cap_bytes > 0 && Number(maxUp) * 1048576 > settings.upload_limits.server_cap_bytes && (
            <div className="notice notice-warn" style={{marginTop:8}}>
              <Icon name="alert"/><div>ค่าที่ตั้งเกินที่เซิร์ฟเวอร์รับได้ ({settings.upload_limits.server_cap_label}) — ต้องเพิ่ม <code>upload_max_filesize</code> และ <code>post_max_size</code> ใน php.ini ด้วย</div>
            </div>
          )}
        </div>
        </>}
        {tab === 'case' && <>
        <h3 style={{fontSize:15,marginBottom:16}}>รหัสสำนวน / เลขรับ</h3>
        <div className="field">
          <label>Prefix รหัสสำนวน</label>
          <div className="vcenter" style={{gap:8}}>
            <input className="input" style={{width:120,fontFamily:'monospace',fontWeight:600,textTransform:'uppercase'}}
              value={prefix} maxLength={10}
              onChange={e=>setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9ก-๙]/g,''))}
            />
          </div>
          <div className="faint tiny" style={{marginTop:4}}>ใช้ตัวอักษรภาษาอังกฤษหรือตัวเลข ไม่มีขีด (-) จะเพิ่มให้อัตโนมัติ</div>
        </div>
        <div className="field">
          <label>เลขลำดับถัดไป <span className="faint" style={{fontWeight:400}}>(ปล่อยว่าง = ต่อจากเลขล่าสุดอัตโนมัติ)</span></label>
          <div className="vcenter" style={{gap:8}}>
            <input className="input" style={{width:120,fontFamily:'monospace',fontWeight:600}} type="number" min="1"
              value={nextSeq} placeholder="อัตโนมัติ"
              onChange={e=>setNextSeq(e.target.value.replace(/\D/g,''))}
            />
            {preview && <span className="faint sm">รหัสถัดไป: <b style={{fontFamily:'monospace',color:'var(--maroon)'}}>{preview}</b></span>}
          </div>
          <div className="faint tiny" style={{marginTop:4}}>ใช้ครั้งเดียว — หลังออกเลขแล้วจะกลับเป็นอัตโนมัติ</div>
        </div>
        </>}
        {msg && <div className={'notice '+(msg.startsWith('บันทึก')?'notice-ok':'notice-err')} style={{marginTop:8}}>{msg}</div>}
        <div style={{marginTop:16,display:'flex',justifyContent:'flex-end'}}>
          <button className="btn btn-primary" disabled={saving} onClick={save}>
            <Icon name="save" style={{width:15,height:15}}/> {saving?'กำลังบันทึก…':'บันทึก'}
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

/* ---------------- TestDataPage — จัดการข้อมูลทดสอบระบบ (admin) ---------------- */
function TestDataPage({ cases = [], onChanged }) {
  const [info, setInfo]   = React.useState(null);
  const [err, setErr]     = React.useState('');
  const [msg, setMsg]     = React.useState('');

  const [sel, setSel]         = React.useState({});   // {caseId: true}
  const [q, setQ]             = React.useState('');
  const [delPw, setDelPw]     = React.useState('');
  const [delErr, setDelErr]   = React.useState('');
  const [delBusy, setDelBusy] = React.useState(false);
  const [confirmDel, setConfirmDel] = React.useState(false);

  const [mainNext, setMainNext] = React.useState('');
  const [mainPw, setMainPw]     = React.useState('');
  const [mainBusy, setMainBusy] = React.useState(false);

  const [grpNext, setGrpNext] = React.useState({});
  const [grpPw, setGrpPw]     = React.useState('');
  const [grpBusy, setGrpBusy] = React.useState(0);

  const load = () => api.getTestDataInfo().then(setInfo).catch(e => setErr(e.message));
  React.useEffect(() => { load(); }, []);

  const flash = (m) => { setMsg(m); setErr(''); setTimeout(()=>setMsg(''), 4000); };

  const kw = q.trim().toLowerCase();
  const rows = cases.filter(c => !kw || c.id.toLowerCase().includes(kw) || (c.subject||'').toLowerCase().includes(kw));
  const idList = Object.keys(sel).filter(id => sel[id]);
  const allVisibleSelected = rows.length > 0 && rows.every(c => sel[c.id]);
  const toggle = (id) => setSel(s => ({ ...s, [id]: !s[id] }));
  const toggleAll = () => {
    if (allVisibleSelected) { const n={...sel}; rows.forEach(c=>delete n[c.id]); setSel(n); }
    else setSel(s => { const n={...s}; rows.forEach(c=>n[c.id]=true); return n; });
  };

  const doDelete = async () => {
    setDelBusy(true); setErr(''); setDelErr(''); setMsg('');
    try {
      const r = await api.testDataAction({ action:'bulk_delete', ids: idList, password: delPw });
      // ลบสำเร็จ — ล้างเฉพาะรายการที่ลบจริง
      setSel(s => { const n={...s}; (r.deleted||[]).forEach(id=>delete n[id]); return n; });
      setDelPw('');
      const failed = r.failed || [];
      if (failed.length) {
        setDelErr(`✓ รหัสผ่านถูกต้อง · ลบสำเร็จ ${r.deleted.length} · ลบไม่ได้ ${failed.length} เรื่อง: ` + failed.map(f=>`${f.id} (${f.error})`).join(', '));
      } else {
        setConfirmDel(false);
        flash(`✓ รหัสผ่านถูกต้อง · ลบสำเร็จ ${r.deleted.length} เรื่อง` + (r.not_found.length ? ` · ไม่พบ ${r.not_found.length} เรื่อง (${r.not_found.join(', ')})` : ''));
      }
      if (onChanged) onChanged(); load();
    } catch(e) {
      // แสดงในกล่องยืนยัน (ไม่ปิดกล่อง ไม่ล้างการเลือก — ข้อมูลยังไม่ถูกลบ)
      setDelErr(/รหัสผ่าน/.test(e.message) ? '✗ รหัสผ่าน admin ไม่ถูกต้อง — ยังไม่ได้ลบข้อมูลใด ๆ' : ('ยังไม่ได้ลบข้อมูล: ' + e.message));
    }
    setDelBusy(false);
  };

  const saveMainSeq = async () => {
    setMainBusy(true); setErr('');
    try {
      const r = await api.testDataAction({ action:'reset_main_seq', next_seq: parseInt(mainNext,10), password: mainPw });
      flash(`ตั้งเลขทะเบียนหลักถัดไป: ${r.next_id}`);
      setMainNext(''); setMainPw(''); load();
    } catch(e) { setErr(e.message); }
    setMainBusy(false);
  };

  const saveGroupSeq = async (gid) => {
    setGrpBusy(gid); setErr('');
    try {
      await api.testDataAction({ action:'reset_group_seq', group_id: gid, next_seq: parseInt(grpNext[gid],10), password: grpPw });
      flash('บันทึกเลขรับกลุ่มแล้ว');
      setGrpNext(s=>({ ...s, [gid]:'' })); load();
    } catch(e) { setErr(e.message); }
    setGrpBusy(0);
  };

  if (!info) return <div className="fade-in"><PageHead title="จัดการข้อมูลทดสอบ" sub="สำหรับผู้ดูแลระบบเท่านั้น"/>{err ? <div className="notice notice-danger"><Icon name="alert"/><div>{err}</div></div> : <LoadingSpinner/>}</div>;

  return (
    <div className="fade-in">
      <PageHead title="จัดการข้อมูลทดสอบ" sub="ลบเรื่องทดสอบ + รีเซ็ตเลขทะเบียน — สำหรับผู้ดูแลระบบเท่านั้น"/>

      {msg && <div className="notice notice-ok" style={{marginBottom:14}}><Icon name="checkCircle"/><div>{msg}</div></div>}
      {err && <div className="notice notice-danger" style={{marginBottom:14}}><Icon name="alert"/><div>{err}</div></div>}

      <div className="card card-pad" style={{marginBottom:18,borderLeft:'3px solid var(--danger)'}}>
        <h3 style={{fontSize:15,marginBottom:6,color:'var(--danger)'}}><Icon name="alert" style={{width:16,height:16}}/> ลบเรื่องทดสอบ (หลายเรื่องพร้อมกัน)</h3>
        <div className="notice notice-danger" style={{marginBottom:12}}><Icon name="alert"/><div>การดำเนินการนี้<b>มีความเสี่ยงสูงและไม่สามารถย้อนกลับได้</b> — จะลบสำนวน ไฟล์ ไทม์ไลน์ การเกษียน การแจ้งเตือน และเลขรับกลุ่มที่เกี่ยวข้องทั้งหมด</div></div>
        <input className="input" value={q} onChange={e=>setQ(e.target.value)} placeholder="ค้นหา รหัส / ชื่อเรื่อง…" style={{maxWidth:340,marginBottom:10}}/>
        <div className="table-wrap" style={{maxHeight:360,overflowY:'auto',border:'1px solid var(--line)',borderRadius:8}}>
          <table className="tbl">
            <thead><tr>
              <th style={{width:40,textAlign:'center'}}><input type="checkbox" checked={allVisibleSelected} onChange={toggleAll}/></th>
              <th>เลขทะเบียน</th><th>ชื่อเรื่อง</th><th>สถานะล่าสุด</th>
            </tr></thead>
            <tbody>
              {rows.map(c => (
                <tr key={c.id} onClick={()=>toggle(c.id)} style={{cursor:'pointer',background: sel[c.id]?'var(--danger-bg,#fef2f2)':undefined}}>
                  <td style={{textAlign:'center'}} onClick={e=>e.stopPropagation()}><input type="checkbox" checked={!!sel[c.id]} onChange={()=>toggle(c.id)}/></td>
                  <td><div className="code sm">{c.id}</div></td>
                  <td style={{maxWidth:360}}><div style={{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.subject}</div></td>
                  <td><StatusBadge s={c.status}/></td>
                </tr>
              ))}
              {rows.length===0 && <tr><td colSpan={4} className="faint sm" style={{textAlign:'center',padding:'14px'}}>ไม่พบเรื่อง</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="faint tiny" style={{marginTop:6}}>เลือก {idList.length} จาก {cases.length} เรื่อง</div>
        {!confirmDel
          ? <button className="btn btn-outline" style={{marginTop:12,color:'var(--danger)',borderColor:'var(--danger)'}} disabled={idList.length===0} onClick={()=>{setConfirmDel(true);setDelErr('');}}>
              <Icon name="x" style={{width:15,height:15}}/> ดำเนินการลบ {idList.length||''} เรื่อง
            </button>
          : <div style={{marginTop:12,padding:'14px 16px',background:'var(--danger-bg,#fef2f2)',borderRadius:8}}>
              <div style={{fontWeight:600,marginBottom:8,color:'var(--danger)'}}>ยืนยันการลบถาวร {idList.length} เรื่อง</div>
              {/* รายการที่จะถูกลบ — แสดงให้เห็นชัดโดยไม่ขึ้นกับช่องค้นหา */}
              <div style={{maxHeight:120,overflowY:'auto',background:'var(--surface)',borderRadius:6,padding:'8px 10px',marginBottom:10,fontSize:12,fontFamily:'monospace',lineHeight:1.8}}>
                {idList.map(id => <span key={id} style={{display:'inline-block',marginRight:8}}>{id}</span>)}
              </div>
              <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:4}}>กรอกรหัสผ่าน admin เพื่อยืนยัน</label>
              <input className="input" type="password" value={delPw} onChange={e=>{setDelPw(e.target.value);setDelErr('');}} placeholder="รหัสผ่าน admin" style={{maxWidth:280}} autoFocus/>
              {delErr && <div className="tiny" style={{color:'var(--danger)',fontWeight:600,marginTop:6}}>{delErr}</div>}
              <div className="vcenter" style={{gap:8,marginTop:10}}>
                <button className="btn btn-ghost" onClick={()=>{setConfirmDel(false);setDelPw('');setDelErr('');}} disabled={delBusy}>ยกเลิก</button>
                <button className="btn btn-primary" style={{background:'var(--danger)'}} disabled={delBusy || !delPw} onClick={doDelete}>{delBusy?'กำลังลบ…':'ยืนยันลบถาวร'}</button>
              </div>
            </div>}
      </div>

      <div className="card card-pad" style={{marginBottom:18}}>
        <h3 style={{fontSize:15,marginBottom:10}}>เลขทะเบียนหนังสือหลัก (ระบบ)</h3>
        <div className="faint sm" style={{marginBottom:10}}>รูปแบบ {info.main.prefix}XXXX · เลขล่าสุดในระบบ: <b className="tnum">{String(info.main.max_seq).padStart(4,'0')}</b>{info.main.next_override ? ` · ตั้งเลขถัดไปไว้: ${String(info.main.next_override).padStart(4,'0')}` : ''}</div>
        <div className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
          <input className="input" type="number" min="1" value={mainNext} onChange={e=>setMainNext(e.target.value)} placeholder="เลขถัดไป" style={{width:120}}/>
          <input className="input" type="password" value={mainPw} onChange={e=>setMainPw(e.target.value)} placeholder="รหัสผ่าน admin" style={{width:200}}/>
          <button className="btn btn-primary" disabled={mainBusy || !mainNext || !mainPw} onClick={saveMainSeq}>{mainBusy?'กำลังบันทึก…':'บันทึก'}</button>
        </div>
        <div className="faint tiny" style={{marginTop:6}}>ต้องมากกว่าเลขล่าสุดที่มีอยู่ ({String(info.main.max_seq).padStart(4,'0')}) เพื่อป้องกันเลขซ้ำ</div>
      </div>

      <div className="card card-pad">
        <h3 style={{fontSize:15,marginBottom:10}}>เลขรับหนังสือของกลุ่ม (ปี {info.year})</h3>
        {info.groups.length === 0
          ? <div className="faint sm">ยังไม่มีกลุ่ม</div>
          : <div style={{display:'flex',flexDirection:'column',gap:10}}>
              {info.groups.map(g => (
                <div key={g.id} className="between" style={{gap:12,flexWrap:'wrap',padding:'10px 0',borderBottom:'1px solid var(--line)'}}>
                  <div style={{minWidth:200}}>
                    <div style={{fontWeight:600}}>{g.name}</div>
                    <div className="faint tiny">{g.recv_prefix || '(ยังไม่ตั้ง prefix)'} · เลขล่าสุด {String(g.max_seq).padStart(5,'0')}{g.next_override ? ` · ตั้งถัดไป ${String(g.next_override).padStart(5,'0')}` : ''}</div>
                  </div>
                  <div className="vcenter" style={{gap:8}}>
                    <input className="input" type="number" min="1" value={grpNext[g.id]||''} onChange={e=>setGrpNext(s=>({...s,[g.id]:e.target.value}))} placeholder="เลขถัดไป" style={{width:110}}/>
                    <button className="btn btn-outline btn-sm" disabled={grpBusy===g.id || !grpNext[g.id] || !grpPw} onClick={()=>saveGroupSeq(g.id)}>{grpBusy===g.id?'…':'บันทึก'}</button>
                  </div>
                </div>
              ))}
              <div className="vcenter" style={{gap:8,marginTop:6}}>
                <Icon name="lock" style={{width:15,height:15,color:'var(--ink-3)'}}/>
                <input className="input" type="password" value={grpPw} onChange={e=>setGrpPw(e.target.value)} placeholder="รหัสผ่าน admin (ใช้กับการบันทึกเลขกลุ่ม)" style={{maxWidth:320}}/>
              </div>
            </div>}
      </div>
    </div>
  );
}

/* ============================================================
   BackupPage — สำรองข้อมูลสำนวนเป็นไฟล์ .zip ตามช่วงเวลา
   admin / dir_admin: คดี + เรื่องธุรการทั่วไป ; head_secretary: เฉพาะธุรการทั่วไป
   ============================================================ */
function BackupPage({ currentUser, onChanged }) {
  const role = currentUser?.role;
  const canAll = role === 'admin' || role === 'dir_admin';

  const today = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

  const [from, setFrom] = React.useState(iso(firstOfMonth));
  const [to, setTo]     = React.useState(iso(today));
  const [scope, setScope] = React.useState(canAll ? 'both' : 'general');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr]   = React.useState('');
  const [msg, setMsg]   = React.useState('');
  const [log, setLog]   = React.useState(null);

  // นำเข้าเพื่อกู้คืน
  const [rFile, setRFile]   = React.useState(null);
  const [rOver, setROver]   = React.useState(false);
  const [rBusy, setRBusy]   = React.useState(false);
  const [rErr, setRErr]     = React.useState('');
  const [rResult, setRResult] = React.useState(null);
  const [rConfirm, setRConfirm] = React.useState(false);

  const loadLog = () => api.getBackupLog().then(setLog).catch(() => setLog([]));
  React.useEffect(() => { loadLog(); }, []);

  const SCOPE_LABEL = { both:'ทั้งหมด', legal:'เฉพาะคดี', general:'เรื่องธุรการทั่วไป' };
  const fmtSize = (b) => { b = +b||0; return b >= 1048576 ? (b/1048576).toFixed(1)+' MB' : Math.round(b/1024)+' KB'; };
  const fmtWhen = (s) => { const d = new Date((s||'').replace(' ','T')); return isNaN(d) ? (s||'') : d.toLocaleString('th-TH', {dateStyle:'medium', timeStyle:'short'}); };

  const scopeOptions = canAll
    ? [
        { v:'both',    l:'ทั้งหมด',              d:'ทั้งคดีและเรื่องธุรการทั่วไป' },
        { v:'legal',   l:'เฉพาะคดี',            d:'เรื่องที่มอบหมายกลุ่มงานนิติการ' },
        { v:'general', l:'เฉพาะเรื่องธุรการทั่วไป', d:'เรื่องที่มอบหมายกลุ่มบริหารงานทั่วไป' },
      ]
    : [{ v:'general', l:'เรื่องธุรการทั่วไป', d:'เรื่องที่มอบหมายกลุ่มบริหารงานทั่วไป' }];

  const doBackup = async () => {
    setErr(''); setMsg('');
    if (!from || !to) { setErr('กรุณาระบุช่วงวันที่ให้ครบ'); return; }
    if (from > to)    { setErr('วันที่เริ่มต้องไม่อยู่หลังวันที่สิ้นสุด'); return; }
    setBusy(true);
    try {
      const base = window.__APP_BASE__ || '';
      const url  = `${base}/api/backup.php?from=${from}&to=${to}&scope=${scope}`;
      const res  = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'สำรองข้อมูลไม่สำเร็จ');
      }
      const count = res.headers.get('X-Backup-Count') || '?';
      const blob  = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `backup_${scope}_${from}_${to}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setMsg(`ดาวน์โหลดไฟล์สำรองเรียบร้อย — ${count} เรื่อง`);
      loadLog();
    } catch(e) { setErr(e.message); }
    setBusy(false);
  };

  const doRestore = async () => {
    setRErr(''); setRResult(null); setRConfirm(false);
    if (!rFile) { setRErr('กรุณาเลือกไฟล์สำรอง (.zip) ก่อน'); return; }
    setRBusy(true);
    try {
      const r = await api.restoreBackup(rFile, rOver);
      setRResult(r);
      setRFile(null); setROver(false);
      loadLog(); if (onChanged) onChanged();
    } catch(e) { setRErr(e.message); }
    setRBusy(false);
  };

  return (
    <div className="fade-in">
      <PageHead title="สำรองข้อมูล" sub="ส่งออกสำนวนตามช่วงเวลาเป็นไฟล์ .zip (แยกโฟลเดอร์รายเรื่อง)"/>

      {msg && <div className="notice notice-ok" style={{marginBottom:14}}><Icon name="checkCircle"/><div>{msg}</div></div>}
      {err && <div className="notice notice-danger" style={{marginBottom:14}}><Icon name="alert"/><div>{err}</div></div>}

      <div className="card card-pad" style={{maxWidth:640}}>
        <div className="grid" style={{gridTemplateColumns:'1fr 1fr', gap:16, marginBottom:18}}>
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ตั้งแต่วันที่</label>
            <input className="input" type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} style={{width:'100%'}}/>
          </div>
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ถึงวันที่</label>
            <input className="input" type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} style={{width:'100%'}}/>
          </div>
        </div>

        <div style={{marginBottom:18}}>
          <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:8}}>ขอบเขตข้อมูล</label>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {scopeOptions.map(o => (
              <label key={o.v} className={"choice " + (scope===o.v ? "active" : "")} style={{cursor:'pointer'}}>
                <input type="radio" name="scope" checked={scope===o.v} onChange={()=>setScope(o.v)} style={{marginRight:4}}/>
                <div style={{flex:1}}>
                  <div className="ct">{o.l}</div>
                  <div className="cd">{o.d}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        <div className="notice notice-info" style={{marginBottom:16}}><Icon name="info"/><div>
          ไฟล์ .zip จะแยกเป็นโฟลเดอร์ย่อยตามเลขที่สำนวน แต่ละโฟลเดอร์มี <b>case.json</b> (รายละเอียดเรื่อง + ไฟล์)
          และโฟลเดอร์ <b>files/</b> เก็บไฟล์แนบทั้งหมด
        </div></div>

        <button className="btn btn-primary" onClick={doBackup} disabled={busy}>
          <Icon name="download" style={{width:16,height:16}}/> {busy ? 'กำลังสร้างไฟล์สำรอง…' : 'ดาวน์โหลดไฟล์สำรอง (.zip)'}
        </button>
      </div>

      {/* นำเข้าข้อมูลเพื่อกู้คืน */}
      <div className="card card-pad" style={{maxWidth:640, marginTop:18}}>
        <h3 style={{fontSize:15, marginBottom:4}}>นำเข้าข้อมูลเพื่อกู้คืน</h3>
        <div className="faint tiny" style={{marginBottom:14}}>อัปโหลดไฟล์สำรอง (.zip) ที่ส่งออกจากระบบนี้ เพื่อกู้คืนสำนวนและไฟล์แนบ</div>

        {rErr && <div className="notice notice-danger" style={{marginBottom:12}}><Icon name="alert"/><div>{rErr}</div></div>}
        {rResult && <div className="notice notice-ok" style={{marginBottom:12}}><Icon name="checkCircle"/><div>
          กู้คืนสำเร็จ {rResult.imported.length} เรื่อง
          {rResult.skipped.length > 0 && <> · ข้าม {rResult.skipped.length} เรื่อง</>}
          {rResult.errors.length > 0 && <> · ผิดพลาด {rResult.errors.length} เรื่อง</>}
          {rResult.skipped.length > 0 && <div className="tiny faint" style={{marginTop:6}}>ข้าม: {rResult.skipped.join(' · ')}</div>}
          {rResult.errors.length > 0 && <div className="tiny" style={{marginTop:6, color:'var(--danger)'}}>{rResult.errors.join(' · ')}</div>}
        </div></div>}

        <input type="file" accept=".zip" onChange={e=>{ setRFile(e.target.files[0]||null); setRResult(null); setRErr(''); }} style={{marginBottom:12}}/>
        {rFile && <div className="faint sm" style={{marginBottom:12}}><Icon name="file" style={{width:14,height:14}}/> {rFile.name} ({Math.round(rFile.size/1024)} KB)</div>}

        {canAll && <label className="vcenter" style={{gap:8, marginBottom:14, cursor:'pointer'}}>
          <input type="checkbox" checked={rOver} onChange={e=>setROver(e.target.checked)}/>
          <span className="sm">เขียนทับเรื่องที่มีอยู่แล้ว (ถ้าไม่เลือก จะข้ามเรื่องที่ซ้ำ)</span>
        </label>}

        <div className="notice notice-warn" style={{marginBottom:14}}><Icon name="alert"/><div>
          {rOver
            ? <b>โหมดเขียนทับ:</b>
            : 'ค่าเริ่มต้น:'} {rOver
              ? ' เรื่องที่มีเลขซ้ำจะถูกลบและแทนที่ด้วยข้อมูลจากไฟล์สำรอง (ไม่สามารถย้อนกลับได้)'
              : ' เรื่องที่มีเลขซ้ำอยู่แล้วจะถูกข้าม เพิ่มเฉพาะเรื่องใหม่'}
        </div></div>

        {!rConfirm
          ? <button className="btn btn-primary" onClick={()=>{ if(!rFile){setRErr('กรุณาเลือกไฟล์สำรอง (.zip) ก่อน');return;} setRConfirm(true); }} disabled={rBusy}>
              <Icon name="filePlus" style={{width:16,height:16}}/> นำเข้าและกู้คืน
            </button>
          : <div className="vcenter" style={{gap:8}}>
              <span className="sm" style={{fontWeight:600}}>ยืนยันการกู้คืน?</span>
              <button className="btn btn-primary" onClick={doRestore} disabled={rBusy}>{rBusy ? 'กำลังกู้คืน…' : 'ยืนยัน'}</button>
              <button className="btn btn-outline" onClick={()=>setRConfirm(false)} disabled={rBusy}>ยกเลิก</button>
            </div>}
      </div>

      {/* ประวัติการสำรองข้อมูล */}
      <div className="card card-pad" style={{maxWidth:820, marginTop:18}}>
        <h3 style={{fontSize:15, marginBottom:4}}>ประวัติการสำรองข้อมูล</h3>
        <div className="faint tiny" style={{marginBottom:12}}>
          {canAll ? 'บันทึกว่าใครสั่งสำรองข้อมูลเมื่อใด และขอบเขตใด' : 'ประวัติการสำรองข้อมูลของคุณ'}
        </div>
        {log === null
          ? <LoadingSpinner/>
          : log.length === 0
            ? <div className="faint sm" style={{padding:'12px 0'}}>ยังไม่มีประวัติการสำรองข้อมูล</div>
            : <div style={{overflowX:'auto'}}>
                <table className="tbl" style={{width:'100%', fontSize:13, borderCollapse:'collapse'}}>
                  <thead><tr style={{textAlign:'left', color:'var(--ink-3)'}}>
                    <th style={{padding:'8px 10px'}}>เมื่อ</th>
                    <th style={{padding:'8px 10px'}}>ผู้สั่งสำรอง</th>
                    <th style={{padding:'8px 10px'}}>ขอบเขต</th>
                    <th style={{padding:'8px 10px'}}>ช่วงข้อมูล</th>
                    <th style={{padding:'8px 10px', textAlign:'right'}}>จำนวนเรื่อง</th>
                    <th style={{padding:'8px 10px', textAlign:'right'}}>ขนาด</th>
                  </tr></thead>
                  <tbody>
                    {log.map(r => (
                      <tr key={r.id} style={{borderTop:'1px solid var(--line)'}}>
                        <td style={{padding:'8px 10px', whiteSpace:'nowrap'}}>{fmtWhen(r.created_at)}</td>
                        <td style={{padding:'8px 10px'}}>{r.user_name || ('#'+(r.user_id||'?'))}</td>
                        <td style={{padding:'8px 10px'}}>{SCOPE_LABEL[r.scope] || r.scope}</td>
                        <td style={{padding:'8px 10px', whiteSpace:'nowrap'}}>{thDate(r.date_from)} – {thDate(r.date_to)}</td>
                        <td style={{padding:'8px 10px', textAlign:'right'}} className="tnum">{r.case_count}</td>
                        <td style={{padding:'8px 10px', textAlign:'right'}} className="tnum">{fmtSize(r.size_bytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
      </div>
    </div>
  );
}

Object.assign(window, { RoleLabelsPage, SystemSettingsPage, TestDataPage, BackupPage });
