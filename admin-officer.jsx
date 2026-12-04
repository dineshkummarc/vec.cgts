/* ============================================================
   admin-officer.jsx — เจ้าหน้าที่นิติการ/ธุรการ
   แดชบอร์ด · จัดการเรื่อง · รายละเอียดสำนวน · นำเข้าเอกสาร · แต่งตั้งผู้สอบสวน
   ============================================================ */

/* info — ข้อมูลเพิ่มเติมของหน้า แสดงเป็นไอคอน (i) ต่อท้ายคำอธิบาย (ชี้เมาส์/คลิกเพื่ออ่าน) แทนกล่อง notice ใต้หัวหน้า */
function PageHead({ title, sub, info, children }) {
  const tip = info ? <InfoTip>{info}</InfoTip> : null;
  return (
    <div className="page-head between" style={{alignItems:"flex-start"}}>
      <div><h1>{title}{!sub && tip}</h1>{sub && <div className="sub">{sub}{tip}</div>}</div>
      {children && <div className="vcenter">{children}</div>}
    </div>
  );
}

function StatCard({ ic, lbl, num, sub, tone }) {
  const tones = {
    maroon:{bg:"var(--maroon-50)",c:"var(--maroon)"},
    info:{bg:"var(--info-bg)",c:"var(--info)"},
    warn:{bg:"var(--warn-bg)",c:"var(--warn)"},
    ok:{bg:"var(--ok-bg)",c:"var(--ok)"},
    danger:{bg:"var(--danger-bg)",c:"var(--danger)"},
  };
  const t = tones[tone]||tones.maroon;
  return (
    <div className="stat">
      <div className="between" style={{alignItems:"flex-start"}}>
        <div className="lbl">{lbl}</div>
        <div className="ic" style={{background:t.bg,color:t.c}}><Icon name={ic}/></div>
      </div>
      <div className="num tnum" style={{color:t.c}}>{num}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

/* ---------------- แดชบอร์ดเจ้าหน้าที่ ---------------- */
function OfficerDashboard({ cases, officers, openCase, setView }) {
  const cnt = (f)=>cases.filter(f).length;
  const newQ = cases.filter(c=>["received","screening"].includes(c.status));
  const mine = cases.filter(c=>c.assignee==="o2"); // TODO: use current officer id
  return (
    <div className="fade-in">
      <PageHead title="แดชบอร์ดเจ้าหน้าที่นิติการ" sub="ภาพรวมเรื่องร้องเรียน–ร้องทุกข์ในความรับผิดชอบ">
        <button className="btn btn-outline" onClick={()=>setView("import")}><Icon name="filePlus" style={{width:16,height:16}}/> นำเข้าเรื่องจากเอกสาร</button>
        <button className="btn btn-primary" onClick={()=>setView("cases")}><Icon name="inbox" style={{width:16,height:16}}/> จัดการเรื่องทั้งหมด</button>
      </PageHead>

      <div className="grid" style={{gridTemplateColumns:"repeat(4,1fr)",marginBottom:22}}>
        <StatCard ic="inbox" lbl="เรื่องใหม่รอคัดกรอง" num={cnt(c=>["received","screening"].includes(c.status))} sub="ต้องดำเนินการลงทะเบียน" tone="info"/>
        <StatCard ic="clock" lbl="อยู่ระหว่างดำเนินการ" num={cnt(c=>["assigned","investigating","reporting"].includes(c.status))} sub="กำลังสอบสวน/พิจารณา" tone="maroon"/>
        <StatCard ic="alert" lbl="ใกล้/เกินกำหนด SLA" num={cnt(c=>["a","r"].includes(c.sla)&&c.status!=="closed")} sub="ต้องเร่งติดตาม" tone="warn"/>
        <StatCard ic="checkCircle" lbl="เสร็จสิ้น (เดือนนี้)" num={cnt(c=>c.status==="closed")} sub="ปิดสำนวนแล้ว" tone="ok"/>
      </div>

      <div className="grid" style={{gridTemplateColumns:"1.6fr 1fr",alignItems:"start"}}>
        <div className="card">
          <div className="card-h"><h3>เรื่องรอคัดกรอง / ลงทะเบียน</h3><button className="btn btn-ghost btn-sm" onClick={()=>setView("cases")}>ดูทั้งหมด <Icon name="chevR" style={{width:14,height:14}}/></button></div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>รหัส/เลขรับ</th><th>เรื่อง</th><th>ช่องทาง</th><th>สถานะ</th><th></th></tr></thead>
              <tbody>
                {newQ.map(c=>(
                  <tr key={c.id} onClick={()=>openCase(c.id)}>
                    <td><div className="code">{c.id}</div><div className="faint tiny">{c.reg!=="—"?c.reg:"ยังไม่ลงทะเบียน"}</div></td>
                    <td style={{maxWidth:240}}><div style={{fontWeight:500,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.subject}</div>{c.anon&&<div style={{marginTop:4}}><IconTip ic="eyeOff" tone="warn" label="ไม่ประสงค์ออกนาม" desc="ผู้ร้องไม่เปิดเผยตัวตน"/></div>}</td>
                    <td className="sm muted">{c.channel}</td>
                    <td><StatusBadge s={c.status}/></td>
                    <td><Icon name="chevR" style={{width:16,height:16,color:"var(--ink-3)"}}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-h"><h3>งานของฉัน</h3><span className="badge badge-maroon">{mine.length} เรื่อง</span></div>
          <div className="card-pad" style={{display:"flex",flexDirection:"column",gap:14}}>
            {mine.map(c=>(
              <div key={c.id} onClick={()=>openCase(c.id)} style={{cursor:"pointer"}}>
                <div className="between"><div className="code sm">{c.id}</div><SLAText s={c.sla}/></div>
                <div className="sm" style={{fontWeight:500,margin:"4px 0 8px"}}>{c.subject}</div>
                <div className="progress"><i style={{width:c.progress+"%"}}></i></div>
                <div className="between tiny muted" style={{marginTop:6}}><span>{STATUS[c.status].label}</span><span>{c.progress}% · ครบกำหนด {thDate(c.due)}</span></div>
              </div>
            ))}
            {mine.length===0 && <div className="muted sm">ไม่มีงานที่มอบหมายให้ท่าน</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- แดชบอร์ดหัวหน้าธุรการ ---------------- */
function HeadSecretaryDashboard({ cases, officers, openCase, setView, onProposed }) {
  const pending   = cases.filter(c => !c.assignee && c.status === 'received');
  const proposed  = cases.filter(c => !c.assignee && c.status === 'screening');
  const [propModal, setPropModal] = useState(null);

  const caseRow = (c, showPropBtn) => (
    <tr key={c.id}>
      <td onClick={()=>openCase(c.id)} style={{cursor:'pointer'}}>
        <div className="code">{c.id}</div>
        <div className="faint tiny">{c.reg!=="—"?c.reg:"ยังไม่ลงทะเบียน"}</div>
      </td>
      <td onClick={()=>openCase(c.id)} style={{cursor:'pointer',maxWidth:240}}>
        <div style={{fontWeight:500,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.subject}</div>
        {c.anon && <div style={{marginTop:4}}><IconTip ic="eyeOff" tone="warn" label="ไม่ประสงค์ออกนาม" desc="ผู้ร้องไม่เปิดเผยตัวตน"/></div>}
      </td>
      <td className="sm"><span className="badge badge-maroon">{TRACKS[c.track]?.label||'—'}</span></td>
      <td><StatusBadge s={c.status}/></td>
      <td className="sm muted tnum">{thDate(c.received)}</td>
      <td><PriBadge p={c.priority}/></td>
      <td>
        {showPropBtn
          ? <button className="btn btn-primary btn-sm" onClick={()=>setPropModal({case:c})}>
              <Icon name="flag" style={{width:14,height:14}}/> นำเสนอ
            </button>
          : <span className="badge" style={{background:'var(--ok-bg)',color:'var(--ok)'}}>
              <Icon name="check" style={{width:11,height:11}}/> ส่งเกษียนแล้ว
            </span>
        }
      </td>
    </tr>
  );

  return (
    <div className="fade-in">
      <PageHead title="แดชบอร์ดหัวหน้าธุรการ" sub="สำนวนที่ยังไม่ได้รับการมอบหมาย — นำเสนอผู้อำนวยการสำนักนิติการ">
        <button className="btn btn-outline" onClick={()=>setView("cases")}><Icon name="inbox" style={{width:16,height:16}}/> ดูสำนวนทั้งหมด</button>
      </PageHead>

      <div className="grid" style={{gridTemplateColumns:"repeat(3,1fr)",marginBottom:22}}>
        <StatCard ic="inbox"       lbl="รอเกษียน"       num={pending.length}  sub="ต้องนำเสนอผู้อำนวยการ"   tone="warn"/>
        <StatCard ic="flag"        lbl="ส่งเกษียนแล้ว"  num={proposed.length} sub="รอผู้อำนวยการพิจารณา"     tone="info"/>
        <StatCard ic="clock"       lbl="รับเรื่องวันนี้" num={[...pending,...proposed].filter(c=>c.received===new Date().toISOString().slice(0,10)).length} sub="เรื่องที่เข้ามาวันนี้" tone="info"/>
      </div>

      {/* รอเกษียน */}
      <div className="card" style={{marginBottom:20}}>
        <div className="card-h">
          <h3>สำนวนรอเกษียน</h3>
          {pending.length > 0 && <span className="badge badge-warn">{pending.length} เรื่อง</span>}
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>รหัส/เลขรับ</th><th>เรื่อง</th><th>สายงาน</th><th>สถานะ</th><th>วันที่รับ</th><th>ความสำคัญ</th><th></th></tr></thead>
            <tbody>
              {pending.map(c => caseRow(c, true))}
              {pending.length===0 && <tr><td colSpan={7} style={{textAlign:"center",padding:"28px 0",color:"var(--ink-3)"}}>ไม่มีสำนวนรอเกษียน</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* ส่งเกษียนแล้ว รอผู้อำนวยการ */}
      {proposed.length > 0 && (
        <div className="card">
          <div className="card-h">
            <h3 style={{color:'var(--ink-2)'}}>ส่งเกษียนแล้ว — รอผู้อำนวยการพิจารณา</h3>
            <span className="badge">{proposed.length} เรื่อง</span>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>รหัส/เลขรับ</th><th>เรื่อง</th><th>สายงาน</th><th>สถานะ</th><th>วันที่รับ</th><th>ความสำคัญ</th><th></th></tr></thead>
              <tbody>{proposed.map(c => caseRow(c, false))}</tbody>
            </table>
          </div>
        </div>
      )}

      {propModal && (
        <ProposeModal case_={propModal.case} officers={officers}
          onClose={()=>setPropModal(null)}
          onSaved={()=>{ setPropModal(null); onProposed && onProposed(); }}/>
      )}
    </div>
  );
}

/* ---------------- Modal เกษียนเรื่อง (head_secretary) ---------------- */
function ProposeModal({ case_, officers, onClose, onSaved }) {
  const [groups, setGroups]             = useState([]);
  const [users, setUsers]               = useState([]);
  const [selGroups, setSelGroups]       = useState([]);
  const [selPersonnel, setSelPersonnel] = useState([]);
  const NOTE_PREFIX = 'เรียน ผู้อำนวยการสำนักนิติการ\n';
  const [note, setNote]     = useState(NOTE_PREFIX);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // null | {ok:true} | {ok:false, msg:string}

  useEffect(() => {
    // ใช้กลุ่มจริงจากตาราง groups (มี name + dept_name สำหรับจับคู่สมาชิก)
    api.getGroups()
      .then(gs => setGroups((gs||[]).map(g => ({ name: g.name, dept_name: g.dept_name }))))
      .catch(() => api.getLookups('group_name').then(setGroups).catch(() => {}));
    api.getClerks().then(setUsers).catch(() => {});
  }, []);

  // เจ้าหน้าที่ธุรการ (clerk) ทั้งหมดในระบบ — endpoint กรอง clerk ให้แล้ว (role หรือ group_role)
  const clerkUsers = React.useMemo(() => (users||[])
    .slice()
    .sort((a,b) => (a.group_name||'').localeCompare(b.group_name||'','th') || (a.display_name||'').localeCompare(b.display_name||'','th'))
  , [users]);

  // ชุดชื่อกลุ่มที่ใช้จับคู่กับ officers.group_name (ครอบคลุมทั้ง name และ dept_name)
  const matchSet = (() => {
    const set = new Set();
    (groups||[]).forEach(g => {
      if (selGroups.includes(g.name)) {
        set.add(g.name);
        if (g.dept_name) set.add(g.dept_name);
      }
    });
    return set;
  })();

  const toggleGroup = (name) =>
    setSelGroups(prev => prev.includes(name) ? prev.filter(g => g !== name) : [...prev, name]);
  const togglePersonnel = (id) =>
    setSelPersonnel(prev => prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setResult(null);
    try {
      const res = await api.proposeAssign({
        case_id: case_.id,
        proposed_groups:    selGroups.length    ? selGroups    : null,
        proposed_personnel: selPersonnel.length ? selPersonnel : null,
        note: note.trim() || null,
      });
      setResult({ ok: true, id: res?.id });
    } catch(e) {
      setResult({ ok: false, msg: e.message || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ' });
    }
    setSaving(false);
  };

  const checkboxRow = (checked, onToggle, label) => (
    <label style={{display:'flex',alignItems:'center',gap:10,padding:'7px 12px',borderRadius:8,cursor:'pointer',
      background: checked ? 'var(--maroon-50,rgba(120,20,30,.08))' : 'var(--surface-2)',
      border: checked ? '1.5px solid var(--maroon)' : '1.5px solid transparent',
      transition:'background .12s,border .12s'}}>
      <input type="checkbox" checked={checked} onChange={onToggle}
        style={{width:15,height:15,accentColor:'var(--maroon)',flexShrink:0}}/>
      <span style={{fontSize:14,fontWeight: checked ? 600 : 400}}>{label}</span>
    </label>
  );

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:200,padding:24}}>
      <div style={{background:'var(--surface)',borderRadius:12,boxShadow:'0 8px 40px rgba(0,0,0,.35)',width:'100%',maxWidth:680,maxHeight:'90vh',display:'flex',flexDirection:'column'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'18px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
          <h3 style={{margin:0,fontSize:16}}>เกษียนเรื่อง</h3>
          <div className="vcenter" style={{gap:6}}>
            {!result && <AiAssistButton id="propose_assign" title="เกษียนเรื่องเสนอผู้อำนวยการ" label="AI ช่วยเกษียน"
              fields={[
                { key:'groups', label:'กลุ่มงานที่เสนอมอบหมาย', multi:true, options: groups.map(g => g.name) },
                { key:'personnel', label:'เจ้าหน้าที่ธุรการที่เกี่ยวข้อง', multi:true, hint:'ไม่บังคับ — เลือกเฉพาะเมื่อเกี่ยวข้องชัดเจน',
                  options: clerkUsers.map(u => ({ value: u.display_name, label: u.display_name + (u.group_name ? ' (' + u.group_name + ')' : '') })) },
                { key:'note', label:'หมายเหตุถึงผู้อำนวยการ (ข้อความเกษียน)', hint:'ขึ้นต้น "เรียน ผู้อำนวยการสำนักนิติการ" สรุปเรื่องและเสนอมอบหมาย' },
              ]}
              values={{ groups: selGroups.join('|'), personnel: selPersonnel.join('|'), note }}
              context={async () => {
                let c = null; try { c = await api.getCase(case_.id); } catch (e) {}
                return [`เรื่อง ${case_.id}: ${case_.subject || ''}`, c && c.channel && `ช่องทาง/หน่วยงานที่ส่ง: ${c.channel}`, c && c.agency && `หน่วยงานที่เกี่ยวข้อง: ${c.agency}`,
                  c && c.priority && `ความเร่งด่วน: ${c.priority}`, c && c.detail && `รายละเอียด: ${String(c.detail).slice(0, 3000)}`].filter(Boolean).join('\n');
              }}
              apply={p => {
                if (p.groups !== undefined) setSelGroups(p.groups.split('|').filter(Boolean));
                if (p.personnel !== undefined) setSelPersonnel(p.personnel.split('|').filter(Boolean));
                if (p.note !== undefined) setNote(p.note);
              }}/>}
            <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
          </div>
        </div>

        {/* ── ผลลัพธ์หลังกด submit ── */}
        {result ? (
          <div style={{padding:'32px 28px',display:'flex',flexDirection:'column',alignItems:'center',gap:18,textAlign:'center'}}>
            {result.ok ? (
              <>
                <div style={{width:64,height:64,borderRadius:'50%',background:'var(--ok-bg)',display:'grid',placeItems:'center'}}>
                  <Icon name="checkCircle" style={{width:32,height:32,color:'var(--ok)'}}/>
                </div>
                <div>
                  <div style={{fontWeight:700,fontSize:16,marginBottom:4}}>เกษียนเรื่องสำเร็จ</div>
                  <div className="muted sm">บันทึกแล้ว#{result.id} — เรื่องถูกส่งให้ผู้อำนวยการพิจารณาแล้ว</div>
                </div>
                <button className="btn btn-primary" onClick={()=>{ onSaved(); }}>
                  <Icon name="check" style={{width:15,height:15}}/> ปิด
                </button>
              </>
            ) : (
              <>
                <div style={{width:64,height:64,borderRadius:'50%',background:'var(--danger-bg,#fef2f2)',display:'grid',placeItems:'center'}}>
                  <Icon name="alert" style={{width:32,height:32,color:'var(--danger,#dc2626)'}}/>
                </div>
                <div>
                  <div style={{fontWeight:700,fontSize:16,marginBottom:6}}>บันทึกไม่สำเร็จ</div>
                  <div className="notice notice-err" style={{textAlign:'left'}}><Icon name="alert"/><div style={{fontSize:13}}>{result.msg}</div></div>
                </div>
                <div style={{display:'flex',gap:10}}>
                  <button className="btn btn-ghost" onClick={onClose}>ปิด</button>
                  <button className="btn btn-primary" onClick={()=>setResult(null)}>ลองอีกครั้ง</button>
                </div>
              </>
            )}
          </div>
        ) : (
        <form onSubmit={submit} style={{display:'flex',flexDirection:'column',flex:1,minHeight:0,overflow:'hidden'}}>
         <div style={{padding:'20px 24px',display:'flex',flexDirection:'column',gap:16,overflowY:'auto',flex:1}}>
          <div className="notice notice-warn" style={{fontSize:13}}>
            <Icon name="flag"/><div><b>{case_.id}</b> — {case_.subject}</div>
          </div>
          {/* กลุ่มงาน + บุคลากร — 2 คอลัมน์ */}
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,alignItems:'start'}}>
            {/* กลุ่มงาน */}
            <div className="field" style={{margin:0}}>
              <label>เสนอมอบหมายให้กลุ่มงาน <span style={{color:'var(--ink-3)',fontWeight:400}}>(เลือกได้หลายกลุ่ม)</span></label>
              {groups.length === 0
                ? <div className="faint sm" style={{padding:'8px 0'}}>ไม่พบรายการกลุ่มงาน</div>
                : <div style={{display:'flex',flexDirection:'column',gap:6,marginTop:4,maxHeight:240,overflowY:'auto',paddingRight:2}}>
                    {groups.map(g => <React.Fragment key={g.name}>{checkboxRow(selGroups.includes(g.name), ()=>toggleGroup(g.name), g.name)}</React.Fragment>)}
                  </div>
              }
            </div>

            {/* เจ้าหน้าที่ธุรการที่เกี่ยวข้อง — clerk ทุกคนในระบบ (อิสระจากกลุ่มที่เสนอ) */}
            <div className="field" style={{margin:0}}>
              <label>เจ้าหน้าที่ธุรการที่เกี่ยวข้อง <span style={{color:'var(--ink-3)',fontWeight:400}}>(ไม่บังคับ)</span></label>
              {clerkUsers.length > 0
                ? <div style={{display:'flex',flexDirection:'column',gap:6,marginTop:4,maxHeight:240,overflowY:'auto',paddingRight:2}}>
                    {clerkUsers.map(u =>
                      <React.Fragment key={u.id}>{checkboxRow(
                        selPersonnel.includes(u.display_name),
                        ()=>togglePersonnel(u.display_name),
                        <span>{u.display_name}{u.group_name && <span className="faint" style={{fontSize:12}}> · {u.group_name}</span>}</span>
                      )}</React.Fragment>
                    )}
                  </div>
                : <div className="faint sm" style={{padding:'8px 0'}}>ไม่พบเจ้าหน้าที่ธุรการ (clerk) ในระบบ</div>}
            </div>
          </div>

          {/* หมายเหตุ */}
          <div className="field" style={{margin:0}}>
            <label>หมายเหตุถึงผู้อำนวยการ</label>
            <textarea className="input" rows={4} value={note} onChange={e=>setNote(e.target.value)}
              style={{fontFamily:'inherit',lineHeight:1.7}}/>
          </div>

         </div>
          <div style={{display:'flex',gap:10,justifyContent:'flex-end',flexShrink:0,padding:'14px 24px',borderTop:'1px solid var(--line)',background:'var(--surface)'}}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Icon name="flag" style={{width:14,height:14}}/> {saving ? 'กำลังบันทึก…' : 'เกษียน'}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

/* ---------------- หน้าข้อเสนอรอพิจารณา (dir_legal) ---------------- */
function AssignProposalsPage({ proposals, officers, openCase, onApproved, canApprove=true, title="ข้อเสนอรอพิจารณา", sub="ข้อเสนอมอบหมายสำนวนจากหัวหน้าธุรการ", top=null }) {
  const [modal, setModal] = useState(null); // proposal object

  if (proposals.length === 0) {
    return (
      <div className="fade-in">
        <PageHead title={title} sub={sub}/>
        {top}
        <div className="card card-pad" style={{textAlign:'center',color:'var(--ink-3)'}}>{canApprove ? "ไม่มีข้อเสนอมอบหมายที่รอพิจารณา" : "ยังไม่มีเรื่องที่ได้รับมอบหมาย"}</div>
      </div>
    );
  }

  return (
    <div className="fade-in">
      <PageHead title={title} sub={sub}>
        <span className="badge badge-warn">{proposals.length} รายการ</span>
      </PageHead>
      {top}
      <div className="card">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>สำนวน</th><th>เรื่อง</th><th>เสนอโดย</th><th>กลุ่มงานที่เสนอ</th><th>หมายเหตุ</th><th>วันที่เสนอ</th><th></th></tr></thead>
            <tbody>
              {proposals.map(p=>{
                const grps = (() => { try { return p.proposed_groups ? JSON.parse(p.proposed_groups) : []; } catch { return []; } })();
                return (
                  <tr key={p.id} onClick={openCase ? ()=>openCase(p.case_id) : undefined}
                      style={openCase ? {cursor:'pointer'} : {}}>
                    <td><div className="code sm">{p.case_id}</div></td>
                    <td style={{maxWidth:220}}><div style={{fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{p.case_subject}</div></td>
                    <td className="sm">{p.proposed_by_name}</td>
                    <td>{grps.length
                      ? <div style={{display:'flex',flexWrap:'wrap',gap:4}}>{grps.map((g,i)=><span key={i} className="badge badge-info" style={{fontSize:11}}>{g}</span>)}</div>
                      : <span className="faint sm">ไม่ระบุ</span>}
                    </td>
                    <td className="sm muted" style={{maxWidth:200,whiteSpace:'pre-wrap'}}>{p.propose_note || '—'}</td>
                    <td className="sm muted tnum">{thDate(p.created_at?.slice(0,10))}</td>
                    <td>
                      {p.case_lawyer
                        ? <span className="badge badge-ok" style={{fontSize:11}}><span className="dot"></span>มอบหมายนิติกรแล้ว</span>
                        : canApprove
                          ? <button className="btn btn-primary btn-sm" onClick={e=>{e.stopPropagation();setModal(p);}}>
                              <Icon name="gavel" style={{width:14,height:14}}/> มอบหมายสั่งการ
                            </button>
                          : <button className="btn btn-outline btn-sm" onClick={e=>{e.stopPropagation();openCase && openCase(p.case_id);}}>
                              <Icon name="eye" style={{width:14,height:14}}/> ดูรายละเอียด
                            </button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {modal && (
        <ApproveProposalModal proposal={modal} officers={officers}
          onClose={()=>setModal(null)}
          onApproved={(caseId)=>{ setModal(null); onApproved && onApproved(caseId); }}/>
      )}
    </div>
  );
}

/* ---------------- Modal อนุมัติ/แก้ไขข้อเสนอ (dir_legal) ---------------- */
function ApproveProposalModal({ proposal, officers, onClose, onApproved }) {
  const proposedGroups = (() => { try { return proposal.proposed_groups ? JSON.parse(proposal.proposed_groups) : []; } catch { return []; } })();

  const [staffId,     setStaffId]     = useState('');
  const [filterGroup, setFilterGroup] = useState(proposedGroups[0] || '');
  const [note, setNote]               = useState('');
  const [viaClerk, setViaClerk]       = useState(false);   // true = ส่งกลับหัวหน้าธุรการ (ขั้นตอนเดิม)
  const [coGroups, setCoGroups]       = useState(proposedGroups.slice(1));   // กลุ่มร่วมดำเนินการ (นอกจากกลุ่มหลัก)
  const [saving, setSaving]           = useState(false);
  const [err, setErr]                 = useState('');

  // fetch groups จาก API — รายชื่อผู้รับมอบหมายใช้ทะเบียนบุคลากร (officers) ที่ active
  const [sysGroups, setSysGroups] = useState([]);   // [{id,name}]
  useEffect(() => { api.getGroups().then(setSysGroups).catch(() => {}); }, []);

  const pers0 = (() => { try { return proposal.proposed_personnel ? JSON.parse(proposal.proposed_personnel) : []; } catch { return []; } })();
  const isProposedOff = o => pers0.includes(o.name) || pers0.includes(String(o.id)) ||
    (proposal.proposed_officer && String(o.id) === String(proposal.proposed_officer));
  const activeOfficers = (officers || []).filter(o => o.active === undefined || Number(o.active) === 1);

  // ตั้งค่าเริ่มต้น = บุคลากรที่หัวหน้าธุรการเสนอ
  useEffect(() => {
    if (staffId) return;
    const match = activeOfficers.find(o => isProposedOff(o) && (!filterGroup || offGroupOf(o) === filterGroup));
    if (match) setStaffId(String(match.id));
  }, [officers]);

  // เลือกกลุ่มงานแล้ว → แสดงเฉพาะบุคลากรในกลุ่มนั้น; "ทุกกลุ่ม" → แสดงทุกคนจัดตามกลุ่ม
  const offGroupOf = o => o.group || o.group_name || 'ไม่ระบุกลุ่ม';
  const offGroups = (() => {
    const m = {};
    activeOfficers.filter(o => !filterGroup || offGroupOf(o) === filterGroup).forEach(o => { const g = o.group || o.group_name || 'ไม่ระบุกลุ่ม'; (m[g] = m[g] || []).push(o); });
    Object.values(m).forEach(arr => arr.sort((x, y) => (x.name || '').localeCompare(y.name || '', 'th')));
    const rank = g => g === filterGroup ? 0 : proposedGroups.includes(g) ? 1 : g === 'ไม่ระบุกลุ่ม' ? 3 : 2;
    return Object.keys(m).sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, 'th')).map(g => [g, m[g]]);
  })();

  const noteOk = note.trim().length >= 3;

  const direct = !viaClerk;
  const selGroup = sysGroups.find(g => g.name === filterGroup);

  const submit = async (action) => {
    const finalOfficer = direct ? (staffId || null) : (staffId || proposal.proposed_officer || null);
    const miss = [];
    if (direct && !filterGroup)    miss.push('เลือกกลุ่มงานที่จะส่งเรื่องถึง ผอ.กลุ่ม');
    if (!direct && !finalOfficer)  miss.push('เลือกเจ้าหน้าที่ผู้รับผิดชอบ');
    if (!noteOk)                   miss.push('ระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร');
    if (miss.length) { setErr('ยังกรอกไม่ครบ — ' + miss.join(' · ')); return; }
    setSaving(true); setErr('');
    try {
      await api.approveAssign(proposal.id, { action, direct, final_officer: finalOfficer, final_group: filterGroup || null,
        co_groups: filterGroup ? coGroups.filter(g => g !== filterGroup) : [], review_note: note });
      onApproved(proposal.case_id);
    } catch(e) {
      setErr(e.message);
    }
    setSaving(false);
  };

  const grps = proposedGroups;
  const pers = (() => { try { return proposal.proposed_personnel ? JSON.parse(proposal.proposed_personnel) : []; } catch { return []; } })();

  // ผู้ช่วย AI — เสนอผู้รับผิดชอบ/ข้อสั่งการ พร้อมเหตุผลประกอบการตัดสินใจ
  const aiFields = [
    { key:'group', label:'กลุ่มงานที่มอบหมาย', options: sysGroups.map(g => g.name) },
    { key:'staff', label: direct ? 'นิติกรผู้รับผิดชอบ (ไม่บังคับ — เว้นว่างให้ ผอ.กลุ่มเลือก)' : 'เจ้าหน้าที่ผู้รับผิดชอบ', hint:'พิจารณาความเกี่ยวข้องของกลุ่มงานและภาระงาน (จำนวนเรื่องในมือ)',
      options: activeOfficers.map(o => ({ value: String(o.id), label: `${o.name} — ${o.group || o.group_name || 'ไม่ระบุกลุ่ม'}, ${o.load || 0} เรื่องในมือ${isProposedOff(o) ? ', หัวหน้าธุรการเสนอ' : ''}` })) },
    { key:'note', label:'ข้อสั่งการของผู้อำนวยการ', hint:'ภาษาราชการ กระชับ เช่น "มอบ ... ดำเนินการตรวจสอบข้อเท็จจริงและรายงานภายใน ... วัน"' },
  ];
  const aiContext = async () => {
    let c = null; try { c = await api.getCase(proposal.case_id); } catch (e) {}
    return [
      `สำนวน ${proposal.case_id}: ${proposal.case_subject || ''}`,
      c && `ประเภท: ${c.cat || '-'} · ความเร่งด่วน: ${c.priority || '-'} · หน่วยงาน: ${c.agency || '-'} · ช่องทาง: ${c.channel || '-'}`,
      c && c.detail && `รายละเอียดเรื่อง: ${String(c.detail).slice(0, 3000)}`,
      grps.length && `กลุ่มงานที่หัวหน้าธุรการเสนอ: ${grps.join(', ')}`,
      pers.length && `บุคลากรที่หัวหน้าธุรการเสนอ: ${pers.join(', ')}`,
      proposal.propose_note && `หมายเหตุจากหัวหน้าธุรการ: ${proposal.propose_note}`,
    ].filter(Boolean).join('\n');
  };

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:200,padding:'20px 16px'}}>
      <div style={{background:'var(--surface)',borderRadius:14,boxShadow:'0 12px 48px rgba(0,0,0,.38)',width:'100%',maxWidth:680,maxHeight:'92vh',display:'flex',flexDirection:'column'}} onClick={e=>e.stopPropagation()}>

        {/* ── Header ── */}
        <div style={{padding:'18px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',gap:12,flexShrink:0}}>
          <div style={{width:36,height:36,borderRadius:10,background:'color-mix(in srgb,var(--maroon) 12%,transparent)',display:'grid',placeItems:'center',flexShrink:0}}>
            <Icon name="gavel" style={{width:18,height:18,color:'var(--maroon)'}}/>
          </div>
          <div style={{flex:1}}>
            <div style={{fontWeight:700,fontSize:15}}>พิจารณาข้อเสนอมอบหมาย</div>
            <div className="faint tiny">เสนอโดย {proposal.proposed_by_name}</div>
          </div>
          <AiAssistButton id="approve_proposal" title="พิจารณาข้อเสนอมอบหมาย (สั่งการ)" label="AI ช่วยพิจารณา" fields={aiFields}
            values={{ group: filterGroup, staff: staffId, note }} context={aiContext}
            inputHint="เช่น &quot;แนะนำผู้รับผิดชอบที่เหมาะสมและร่างข้อสั่งการ&quot; หรือพูดแนวทางที่ต้องการสั่งการ — เว้นว่างได้"
            apply={p => {
              let g = p.group !== undefined ? p.group : filterGroup;
              if (p.staff !== undefined) {
                setStaffId(p.staff);
                const o = activeOfficers.find(x => String(x.id) === String(p.staff));
                if (o && g && offGroupOf(o) !== g) g = offGroupOf(o);   // รายชื่อแสดงตามกลุ่ม — ให้กลุ่มตรงกับผู้ที่เลือก
              }
              if (g !== filterGroup) setFilterGroup(g);
              if (p.note !== undefined) setNote(p.note);
            }}/>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>

        {/* ── Body (scrollable) ── */}
        <div style={{overflowY:'auto',flex:1,padding:'20px 24px',display:'flex',flexDirection:'column',gap:16}}>

          {/* สำนวน */}
          <div style={{background:'var(--surface-2)',borderRadius:10,padding:'12px 16px',display:'flex',gap:12,alignItems:'flex-start'}}>
            <Icon name="inbox" style={{width:18,height:18,color:'var(--maroon)',flexShrink:0,marginTop:2}}/>
            <div>
              <div style={{fontSize:12,color:'var(--ink-3)',marginBottom:2}}>สำนวน</div>
              <div><span className="code" style={{fontSize:13}}>{proposal.case_id}</span> <span style={{fontWeight:500,fontSize:14}}>{proposal.case_subject}</span></div>
            </div>
          </div>

          {/* กลุ่ม + บุคลากร (2 คอลัมน์ถ้ามีทั้งคู่) */}
          {(grps.length > 0 || pers.length > 0) && (
            <div style={{display:'grid',gridTemplateColumns: grps.length && pers.length ? '1fr 1fr' : '1fr',gap:12}}>
              {grps.length > 0 && (
                <div style={{background:'var(--surface-2)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--ink-3)',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>กลุ่มงานที่เสนอ</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                    {grps.map((g,i)=><span key={i} className="badge badge-info" style={{fontSize:12}}>{g}</span>)}
                  </div>
                </div>
              )}
              {pers.length > 0 && (
                <div style={{background:'var(--surface-2)',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:11,color:'var(--ink-3)',marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>บุคลากรที่เกี่ยวข้อง</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                    {pers.map(pid => {
                      const o = officerById(officers, pid);
                      return o
                        ? <div key={pid} className="vcenter" style={{gap:5,background:'var(--surface)',borderRadius:6,padding:'3px 10px',border:'1px solid var(--line)'}}>
                            <span className="avatar avatar-sm" style={{width:20,height:20,fontSize:9}}>{o.init}</span>
                            <span style={{fontSize:12}}>{o.name}</span>
                          </div>
                        : <span key={pid} className="faint tiny">{pid}</span>;
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* หมายเหตุจากหัวหน้าธุรการ */}
          {proposal.propose_note && (
            <div style={{borderLeft:'3px solid var(--maroon)',paddingLeft:14,background:'var(--surface-2)',borderRadius:'0 10px 10px 0',padding:'12px 14px 12px 16px'}}>
              <div style={{fontSize:11,color:'var(--ink-3)',marginBottom:4,textTransform:'uppercase',letterSpacing:'.04em'}}>หมายเหตุจากหัวหน้าธุรการ</div>
              <pre style={{margin:0,fontFamily:'inherit',whiteSpace:'pre-wrap',fontSize:13,lineHeight:1.7,color:'var(--ink-2)'}}>{proposal.propose_note}</pre>
            </div>
          )}

          <hr style={{border:'none',borderTop:'1px solid var(--line)',margin:'2px 0'}}/>

          {/* Form: กลุ่มงาน + เจ้าหน้าที่ (2 คอลัมน์) */}
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
            <div className="field" style={{margin:0}}>
              <label style={{fontSize:13}}>{coGroups.length ? 'กลุ่มหลัก' : 'กลุ่มงาน'}{direct && <span className="req"> *</span>}</label>
              <select className="input" value={filterGroup} onChange={e=>{
                const g = e.target.value; setFilterGroup(g);
                const cur = activeOfficers.find(o => String(o.id) === String(staffId));
                if (g && cur && offGroupOf(cur) !== g) setStaffId('');
              }}>
                <option value="">{direct ? '— เลือกกลุ่มงาน —' : '— ทุกกลุ่ม —'}</option>
                {sysGroups.map(g=>(
                  <option key={g.id} value={g.name}>{g.name}{proposedGroups.includes(g.name) ? ' ✓' : ''}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{margin:0}}>
              <label style={{fontSize:13}}>{direct ? <>นิติกรผู้รับผิดชอบ <span className="faint" style={{fontWeight:400}}>(ไม่บังคับ)</span></> : <>มอบหมายเจ้าหน้าที่ <span className="req">*</span></>}</label>
              <select className="input" value={staffId} onChange={e=>setStaffId(e.target.value)}>
                <option value="">{direct ? '— ไม่ระบุ ให้ ผอ.กลุ่มพิจารณาเลือก —' : '— เลือกเจ้าหน้าที่ —'}</option>
                {offGroups.map(([g, list]) => (
                  <optgroup key={g} label={g}>
                    {list.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.name}{o.load ? ` (${o.load} เรื่อง)` : ''}{isProposedOff(o) ? '  ✓' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          {filterGroup && sysGroups.length > 1 && (
            <div style={{marginTop:-4}}>
              <div style={{fontSize:13,marginBottom:6}}>กลุ่มร่วมดำเนินการ <span className="faint" style={{fontWeight:400}}>(เลือกได้หลายกลุ่ม — ผอ.กลุ่มที่เลือกจะได้รับแจ้งและเห็นเรื่องนี้)</span></div>
              <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                {sysGroups.filter(g => g.name !== filterGroup).map(g => {
                  const on = coGroups.includes(g.name);
                  return <button key={g.id} type="button" className={"chip" + (on ? " active" : "")}
                    onClick={() => setCoGroups(cs => on ? cs.filter(x => x !== g.name) : [...cs, g.name])}>
                    {on && <Icon name="check" style={{width:12,height:12}}/>} {g.name}{proposedGroups.includes(g.name) ? ' ✓' : ''}
                  </button>;
                })}
              </div>
            </div>
          )}

          {direct && filterGroup && (
            <div className="faint tiny" style={{marginTop:-6}}>
              ส่งเรื่องถึง <b style={{color:'var(--ink-2)'}}>{selGroup?.leader_name ? `ผอ.กลุ่ม — ${selGroup.leader_name}` : 'ผอ.กลุ่ม'}</b> โดยตรง
              {staffId ? ' · ผอ.กลุ่มยืนยันหรือเปลี่ยนนิติกรได้ก่อนส่งเรื่อง' : ' · ผอ.กลุ่มเป็นผู้เลือกนิติกร'}
              {selGroup && !selGroup.leader_id && <span style={{color:'var(--danger)'}}> · กลุ่มนี้ยังไม่ได้กำหนดหัวหน้ากลุ่ม</span>}
            </div>
          )}

          <div className="field" style={{margin:0}}>
            <label style={{fontSize:13}}>ข้อสั่งการ <span className="req">*</span></label>
            <textarea className="input" rows={3} value={note} onChange={e=>setNote(e.target.value)}
              placeholder="ระบุข้อสั่งการจากผู้อำนวยการ (อย่างน้อย 3 ตัวอักษร)"
              style={{resize:'vertical'}}/>
            {!noteOk && note.length > 0 && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>ข้อสั่งการต้องมีอย่างน้อย 3 ตัวอักษร</div>}
          </div>

          <label className="vcenter" style={{gap:8,cursor:'pointer',fontSize:13,alignItems:'flex-start'}}>
            <input type="checkbox" checked={viaClerk} style={{marginTop:3}} onChange={e=>{
              setViaClerk(e.target.checked);
              const cur = activeOfficers.find(o => String(o.id) === String(staffId));
              if (cur && filterGroup && offGroupOf(cur) !== filterGroup) setStaffId('');
            }}/>
            <span>ส่งกลับไปหาหัวหน้าธุรการ <span className="faint">(ขั้นตอนเดิม — เจ้าหน้าที่ที่มอบหมายเกษียนเรื่องเสนอ ผอ.กลุ่มต่อ)</span></span>
          </label>

          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
        </div>

        {/* ── Footer ── */}
        <div style={{padding:'14px 24px',borderTop:'1px solid var(--line)',display:'flex',gap:10,justifyContent:'flex-end',flexShrink:0,background:'var(--surface)'}}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={()=>submit('approve')} disabled={saving}>
            {saving ? <LoadingSpinner/> : <><Icon name="gavel" style={{width:14,height:14}}/> สั่งการ</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- รายการเรื่องทั้งหมด ---------------- */
function CaseListPage({ cases, officers, openCase, title="จัดการเรื่องร้องเรียน–ร้องทุกข์", sub="เรื่องทั้งหมดในระบบ พร้อมสถานะและการติดตาม SLA", lockTrack, defaultStatus="all", top=null }) {
  const [q, setQ]           = useState("");
  const [matchMode, setMatchMode] = useState("any");
  const [scope, setScope]   = useState("all");
  const [track, setTrack]   = useState(lockTrack||"all");
  const [status, setStatus] = useState(defaultStatus);
  const [src, setSrc]       = useState("all");   // ช่องทาง: all | web (แจ้งผ่านเว็บไซต์) | doc
  const [grp, setGrp]       = useState("all");   // กลุ่มงานที่ได้รับมอบหมาย: all | __none__ | ชื่อกลุ่ม
  const [sysGroups, setSysGroups] = useState([]);
  useEffect(() => { api.getGroups().then(gs => setSysGroups((gs || []).map(g => g.name))).catch(() => {}); }, []);
  const grpOpts = [...new Set([...sysGroups, ...cases.flatMap(c => [c.assigned_group, ...(c.co_groups || [])]).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'th'));
  const inGrp = (c, g) => c.assigned_group === g || (c.co_groups || []).includes(g);
  const grpCount = (g) => cases.filter(c => g === "__none__" ? !c.assigned_group : inGrp(c, g)).length;

  const keywords = q.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const caseText = (c, sc) => {
    const o = officerById(officers, c.assignee);
    switch(sc) {
      case "subject":  return (c.subject + " " + c.agency + " " + (c.detail||"")).toLowerCase();
      case "track":    return ((TRACKS[c.track]?.label||"") + " " + (c.cat||"")).toLowerCase();
      case "officer":  return (o?.name||"").toLowerCase();
      case "number":   return (c.id + " " + c.reg + " " + (c.orig_doc_no||"")).toLowerCase();
      default:         return (c.subject + " " + c.id + " " + c.reg + " " + (c.orig_doc_no||"") + " " + c.agency + " " + (c.detail||"") + " " + (TRACKS[c.track]?.label||"") + " " + (o?.name||"")).toLowerCase();
    }
  };

  const list = cases.filter(c=>{
    if(track!=="all" && c.track!==track) return false;
    if(status!=="all" && c.status!==status) return false;
    if(src!=="all" && caseSource(c)!==src) return false;
    if(grp==="__none__" ? !!c.assigned_group : (grp!=="all" && !inGrp(c, grp))) return false;
    if(keywords.length > 0) {
      const text = caseText(c, scope);
      const match = matchMode === "all"
        ? keywords.every(k => text.includes(k))
        : keywords.some(k => text.includes(k));
      if(!match) return false;
    }
    return true;
  });

  const stChips = [["all","ทั้งหมด"],["received","รับเรื่อง"],["screening","คัดกรอง"],["investigating","สอบสวน"],["reporting","รายงานผล"],["closed","เสร็จสิ้น"]];
  const scopeOpts = [["all","ทุกฟิลด์"],["subject","เรื่อง/หน่วยงาน"],["number","รหัส/เลขรับ"],["officer","ผู้รับผิดชอบ"],["track","สายงาน"]];

  return (
    <div className="fade-in">
      <PageHead title={title} sub={sub}/>
      {top}
      <div className="fbar-card">
        <div className="fbar">
          <div className="fbar-search">
            <Icon name="search"/>
            <input className="input" placeholder="ค้นหา — คั่นหลายคำด้วยช่องว่าง" value={q} onChange={e=>setQ(e.target.value)}/>
          </div>
          <select className="input" value={scope} onChange={e=>setScope(e.target.value)} title="ค้นหาในฟิลด์">
            {scopeOpts.map(([v,l])=><option key={v} value={v}>{l}</option>)}
          </select>
          <div className="seg" title="วิธีจับคู่คำค้น">
            <button className={matchMode==="any"?"active":""} onClick={()=>setMatchMode("any")} title="ตรงกับคำใดคำหนึ่ง">OR</button>
            <button className={matchMode==="all"?"active":""} onClick={()=>setMatchMode("all")} title="ตรงกับทุกคำ">AND</button>
          </div>
          <select className="input" value={status} onChange={e=>setStatus(e.target.value)} title="สถานะ">
            {stChips.map(([v,l])=><option key={v} value={v}>{v==="all" ? "ทุกสถานะ" : l} ({v==="all" ? cases.length : cases.filter(c=>c.status===v).length})</option>)}
          </select>
          <select className="input" value={grp} onChange={e=>setGrp(e.target.value)} title="กลุ่มงานที่ได้รับมอบหมาย">
            <option value="all">ทุกกลุ่มงาน</option>
            {grpOpts.map(g => <option key={g} value={g}>{g} ({grpCount(g)})</option>)}
            <option value="__none__">ยังไม่ได้มอบหมายกลุ่ม ({grpCount("__none__")})</option>
          </select>
          <select className="input" value={src} onChange={e=>setSrc(e.target.value)} title="ช่องทางที่รับเรื่อง">
            {CASE_SOURCE_OPTS.map(([v,l]) => <option key={v} value={v}>{l} ({v==="all" ? cases.length : cases.filter(c=>caseSource(c)===v).length})</option>)}
          </select>
          {!lockTrack &&
            <select className="input" value={track} onChange={e=>setTrack(e.target.value)} title="สายงาน">
              {[["all","ทุกสายงาน"],["discipline","ด้านวินัย"],["legal","ด้านกฎหมาย"],["general","บริหารงานทั่วไป"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}
            </select>}
          <span className="fbar-meta">{list.length} / {cases.length} เรื่อง</span>
          {(q || status!=="all" || grp!=="all" || src!=="all" || (!lockTrack && track!=="all")) &&
            <button className="btn btn-ghost btn-sm" onClick={()=>{ setQ(""); setStatus("all"); setGrp("all"); setSrc("all"); if (!lockTrack) setTrack("all"); }}>ล้าง</button>}
        </div>
        {keywords.length > 1 && (
          <div className="fbar-tags">
            <span className="faint tiny">คำค้น ({matchMode==="all"?"ต้องมีทุกคำ":"มีคำใดคำหนึ่ง"}):</span>
            {keywords.map((k,i)=><span key={i} className="badge badge-maroon" style={{fontSize:11.5}}>{k}</span>)}
          </div>
        )}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>รหัส / เลขรับ</th><th>เรื่อง</th><th>สายงาน / หมวด</th><th>ผู้รับผิดชอบ</th><th>สถานะ</th><th>SLA</th><th>ครบกำหนด</th></tr></thead>
            <tbody>
              {list.map(c=>{
                const o = officerById(officers, c.assignee);
                return (
                  <tr key={c.id} onClick={()=>openCase(c.id)}>
                    <td><div className="code">{c.id}</div><div className="faint tiny">{c.reg}</div></td>
                    <td style={{maxWidth:260}}>
                      <div style={{fontWeight:500,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.subject}</div>
                      <div className="vcenter" style={{gap:6,marginTop:3}}>
                        <PriBadge p={c.priority}/>
                        <ClassIcon c={c.cls}/>
                      </div>
                    </td>
                    <td className="sm"><span className="badge badge-maroon">{TRACKS[c.track]?.label||c.track}</span><div className="faint tiny" style={{marginTop:3}}>{c.cat}</div></td>
                    <td>{o ? <div className="vcenter"><span className="avatar avatar-sm">{o.init}</span><span className="sm">{(o.name||"").split(" ")[0]}</span></div> : <span className="faint sm">ยังไม่มอบหมาย</span>}</td>
                    <td>
                      <span className="status-icons">
                        <StatusBadge s={c.status}/>
                        {c.status==="reporting" && !c.report_sent_at &&
                          <IconTip ic="send" tone="warn" label="ยังไม่ได้ส่งรายงาน" desc="ยังไม่ได้ส่งรายงานให้ ผอ.กลุ่ม"/>}
                      </span>
                    </td>
                    <td><SLAText s={c.sla}/></td>
                    <td className="sm muted tnum">{thDate(c.due)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {list.length===0 && <div className="card-pad muted" style={{textAlign:"center"}}>ไม่พบเรื่องที่ตรงกับเงื่อนไข</div>}
      </div>
    </div>
  );
}

/* ---- เรื่องที่ผ่านมือฉัน — ทุกเรื่องที่เคยส่งถึง/ดำเนินการโดยผู้ใช้ รวมเรื่องที่ถูกตีกลับ ยกเลิก หรือโอนให้ผู้อื่นแล้ว ---- */
const INVOLVE_LABEL = {
  created:'ลงทะเบียน/นำเข้า', notified:'ได้รับแจ้ง/ส่งถึง', proposed:'เกษียนเสนอ', reviewed:'พิจารณา/สั่งการ',
  proposed_to:'ถูกเสนอชื่อ', task:'งานในขั้นตอน', acted:'ดำเนินการในเรื่อง', current:'ผู้รับผิดชอบปัจจุบัน',
};
function MyCaseHistoryPage({ openCase }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('all');   // all | mine | passed | ended
  useEffect(() => {
    api.getCases({ scope: 'history' }).then(setRows).catch(e => { setErr(e.message); setRows([]); });
  }, []);
  const ended = (c) => ['closed', 'rejected'].includes(c.status);
  const kw = q.trim().toLowerCase();
  const list = (rows || []).filter(c =>
    (mode === 'all' || (mode === 'mine' && c.still_mine) || (mode === 'passed' && !c.still_mine && !ended(c)) || (mode === 'ended' && ended(c))) &&
    (!kw || [c.id, c.subject, c.agency, c.reg, c.orig_doc_no].some(v => String(v || '').toLowerCase().includes(kw))));
  const cnt = (m) => (rows || []).filter(c => m === 'mine' ? c.still_mine : m === 'passed' ? (!c.still_mine && !ended(c)) : m === 'ended' ? ended(c) : true).length;
  const fmtAt = (s) => s ? thDate(String(s).slice(0, 10)) + ' ' + String(s).slice(11, 16) : '—';
  return (
    <div className="fade-in">
      <PageHead title="เรื่องที่ผ่านมือฉัน" sub="ติดตามทุกเรื่องที่เคยส่งถึงหรือผ่านการดำเนินการของท่าน — รวมเรื่องที่ถูกตีกลับ ยกเลิก หรือส่งต่อให้ผู้อื่นแล้ว"/>
      <div className="card">
        <div className="card-pad vcenter" style={{gap:10,flexWrap:'wrap',borderBottom:'1px solid var(--line)'}}>
          <div className="seg">
            {[['all','ทั้งหมด'],['mine','ยังรับผิดชอบอยู่'],['passed','ส่งต่อ/ตีกลับแล้ว'],['ended','ปิด/ยกเลิกแล้ว']].map(([k, l]) => (
              <button key={k} className={mode === k ? 'active' : ''} onClick={() => setMode(k)}>{l} <span className="faint tnum">({cnt(k)})</span></button>
            ))}
          </div>
          <input className="input" style={{flex:'1 1 220px',maxWidth:320,marginLeft:'auto'}} placeholder="ค้นหารหัส หัวข้อ หน่วยงาน เลขหนังสือ…" value={q} onChange={e => setQ(e.target.value)}/>
        </div>
        {err && <div className="card-pad"><div className="notice notice-err" style={{margin:0}}><Icon name="alert"/><div>{err}</div></div></div>}
        {rows === null ? <SkeletonRows rows={6}/> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>เรื่อง</th><th>สถานะปัจจุบัน</th><th>ความเกี่ยวข้องของท่าน</th><th>ล่าสุด</th></tr></thead>
              <tbody>
                {list.map(c => (
                  <tr key={c.id} onClick={() => openCase(c.id)} style={{cursor:'pointer'}}>
                    <td style={{maxWidth:420}}>
                      <div className="tiny vcenter" style={{gap:6,flexWrap:'wrap'}}>
                        <span className="faint" style={{fontFamily:'monospace'}}>{c.id}</span>
                        {c.orig_doc_no && <span className="orig-no" title="เลขหนังสือเดิม">{c.orig_doc_no}</span>}
                      </div>
                      <div style={{fontWeight:600}}>{c.subject}</div>
                      {c.agency && <div className="tiny muted">{c.agency}</div>}
                    </td>
                    <td>
                      <span className="status-icons">
                        <StatusBadge s={c.status}/>
                        {c.still_mine
                          ? <IconTip ic="user" tone="ok" label="ท่านรับผิดชอบอยู่" desc="เรื่องนี้อยู่ในความรับผิดชอบของท่านขณะนี้"/>
                          : ended(c)
                            ? <IconTip ic="check" tone="neutral" label="สิ้นสุดแล้ว" desc="เรื่องนี้ดำเนินการสิ้นสุดแล้ว"/>
                            : <IconTip ic="forward" tone="neutral" label="อยู่ที่ผู้อื่น" desc="ส่งต่อไปยังผู้อื่นแล้ว ท่านไม่ได้รับผิดชอบอยู่"/>}
                      </span>
                    </td>
                    <td className="tiny">{(c.involved_kinds || []).filter(k => k !== 'current').map(k => INVOLVE_LABEL[k] || k).join(' · ') || '—'}</td>
                    <td className="tiny muted tnum" style={{whiteSpace:'nowrap'}}>{fmtAt(c.involved_last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length === 0 && <div className="card-pad muted" style={{textAlign:'center'}}>{rows.length ? 'ไม่พบเรื่องที่ตรงกับเงื่อนไข' : 'ยังไม่มีเรื่องที่ผ่านมือท่าน'}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---- PdfModal — แสดง PDF ใน modal ขนาดใหญ่ ---- */
function PdfModal({ url, filename, onClose }) {
  const downloadUrl = url.replace('&inline=1','').replace('?inline=1','');
  // ปิดด้วยปุ่ม Esc ได้เสมอ
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // render ผ่าน portal ที่ <body> — ถ้าอยู่ใน element ที่มี transform/stacking context (เช่น .fade-in, modal)
  // แถบเครื่องมือ (ปุ่มปิด) จะถูกแถบ "กำลังสวมสิทธิ์" (zIndex 9999) บังได้
  return ReactDOM.createPortal(
    <>
      {/* backdrop + iframe container — zIndex เหนือ banner (9999) */}
      <div style={{
        position:'fixed', inset:0, background:'#1a0a0e',
        zIndex:10050, display:'flex', flexDirection:'column',
      }}>
        {/* toolbar — fixed ที่ระดับเดียวกับ modal แต่อยู่บนสุด */}
        <div style={{
          display:'flex', alignItems:'center', gap:12, flexShrink:0,
          padding:'10px 16px', background:'#2d1217',
          borderBottom:'1px solid rgba(255,255,255,.12)',
        }}>
          <Icon name="file" style={{width:16,height:16,color:'#f87171',flexShrink:0}}/>
          <span style={{flex:1,fontSize:13,color:'#fff',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
            {filename}
          </span>
          <a href={downloadUrl} download={filename}
             style={{
               color:'#93c5fd', fontSize:12, textDecoration:'none',
               display:'flex', alignItems:'center', gap:4,
               padding:'4px 10px', borderRadius:6,
               background:'rgba(147,197,253,.12)', border:'1px solid rgba(147,197,253,.3)',
             }}>
            <Icon name="download" style={{width:13,height:13}}/> ดาวน์โหลด
          </a>
          <button onClick={onClose} style={{
            background:'var(--maroon)', border:'none', color:'#fff',
            borderRadius:6, padding:'5px 16px', cursor:'pointer',
            fontSize:13, fontWeight:700, letterSpacing:'.5px',
          }} title="ปิด (Esc)">✕ ปิด</button>
        </div>
        {/\.(jpe?g|png|gif|webp|bmp)$/i.test(filename||'')
          ? <div style={{flex:1, overflow:'auto', display:'flex', alignItems:'center', justifyContent:'center', padding:16}}>
              <img src={url} alt={filename} style={{maxWidth:'100%', maxHeight:'100%', objectFit:'contain', background:'#fff'}}/>
            </div>
          : <iframe
              src={url}
              style={{flex:1, width:'100%', border:'none', display:'block'}}
              title={filename}
            />}
      </div>
    </>,
    document.body
  );
}

/* ---- modal ยืนยันการเสร็จสิ้นขั้นตอน (ต้องมี note หรือ PDF) ---- */
function StepDoneModal({ step, onConfirm, onClose }) {
  const [note,    setNote]    = React.useState('');
  const [file,    setFile]    = React.useState(null);
  const [busy,    setBusy]    = React.useState(false);
  const [err,     setErr]     = React.useState('');
  const fileRef = React.useRef(null);

  // เช็คลิสต์รูปแบบคำสั่ง (เฉพาะขั้น "ออกคำสั่ง")
  const isOrder = step.step_key === 'order' || step.step_key === 'ga_order';
  const [orderTemplates, setOrderTemplates] = React.useState([]);
  const [orderSel, setOrderSel] = React.useState(() => Array.isArray(step.order_items) ? step.order_items : []);

  // ขั้น "ออกคำสั่ง": ต้องมีอย่างน้อยอย่างใดอย่างหนึ่ง — เลือกคำสั่ง ≥1 / พิมพ์ ≥3 ตัวอักษร / แนบไฟล์
  const valid = isOrder
    ? (orderSel.length >= 1 || note.trim().length >= 3 || !!file)
    : true;
  React.useEffect(() => {
    if (isOrder) api.getLookups('order_template').then(setOrderTemplates).catch(()=>{});
  }, [isOrder]);
  const toggleOrder = (name) => setOrderSel(sel => sel.includes(name) ? sel.filter(x=>x!==name) : [...sel, name]);

  async function submit(e) {
    e.preventDefault();
    if (!valid) { setErr('ยังกรอกไม่ครบ — เลือกการสั่งการอย่างน้อย 1 ข้อ / พิมพ์ความเห็น ≥3 ตัวอักษร / แนบไฟล์อย่างน้อย 1 ไฟล์'); return; }
    setBusy(true); setErr('');
    try {
      await onConfirm({ note: note.trim(), file, orderItems: isOrder ? orderSel : undefined });
      onClose();
    } catch(ex) { setErr(ex.message); }
    setBusy(false);
  }

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:300,padding:24}}>
      <div style={{background:'var(--surface)',borderRadius:12,width:'100%',maxWidth:480,boxShadow:'0 8px 40px rgba(0,0,0,.35)'}}
           onClick={e=>e.stopPropagation()}>
        <div style={{padding:'16px 20px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
          <h3 style={{margin:0,fontSize:16}}>บันทึกการดำเนินการ — {step.label}</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <form onSubmit={submit} style={{padding:'16px 20px',display:'flex',flexDirection:'column',gap:14}}>
          {isOrder && (
            <div>
              <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>
                ข้อสั่งการ <span style={{color:'var(--ink-3)',fontWeight:400}}>(เลือกได้หลายข้อ)</span>
              </label>
              {orderTemplates.length === 0
                ? <div className="faint sm" style={{padding:'6px 0'}}>ยังไม่มีรูปแบบคำสั่ง — เพิ่มได้ที่หน้า “รายการอ้างอิง”</div>
                : <div style={{display:'flex',flexDirection:'column',gap:6,maxHeight:220,overflowY:'auto',border:'1px solid var(--line)',borderRadius:8,padding:'8px 10px'}}>
                    {orderTemplates.map(t=>(
                      <label key={t.id} className="vcenter" style={{gap:8,fontSize:13,cursor:'pointer',padding:'3px 0'}}>
                        <input type="checkbox" checked={orderSel.includes(t.name)} onChange={()=>toggleOrder(t.name)}/>
                        <span>{t.name}</span>
                      </label>
                    ))}
                  </div>}
            </div>
          )}
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>
              บันทึกการดำเนินการ
            </label>
            <textarea
              className="input"
              rows={4}
              placeholder="พิมพ์สรุปผลการดำเนินการ เช่น รับเรื่องแล้ว ส่งต่อให้ผู้รับผิดชอบ ..."
              value={note}
              onChange={e=>{ setNote(e.target.value); setErr(''); }}
              style={{width:'100%',resize:'vertical',fontSize:13}}
            />
          </div>
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>
              แนบไฟล์ PDF <span style={{color:'var(--ink-3)',fontWeight:400}}>(ไม่เกิน {maxUploadLabel()})</span>
            </label>
            {file ? (
              <div className="vcenter" style={{gap:8,padding:'8px 12px',background:'var(--surface-2)',borderRadius:8,fontSize:13}}>
                <Icon name="file" style={{width:16,height:16,color:'var(--danger)'}}/>
                <span style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{file.name}</span>
                <span style={{color:'var(--ink-3)',fontSize:11}}>{(file.size/1024).toFixed(0)} KB</span>
                <button type="button" className="icon-btn" onClick={()=>{ setFile(null); fileRef.current.value=''; }}>
                  <Icon name="x" style={{width:14,height:14}}/>
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm"
                style={{width:'100%',border:'1.5px dashed var(--border)',padding:'10px',fontSize:13}}
                onClick={()=>fileRef.current?.click()}>
                <Icon name="upload" style={{width:15,height:15}}/> เลือกไฟล์ PDF
              </button>
            )}
            <input ref={fileRef} type="file" accept=".pdf,application/pdf" style={{display:'none'}}
              onChange={e=>{ const f=e.target.files[0]; if(f){ setFile(f); setErr(''); } }}/>
          </div>
          {isOrder && !valid && (
            <div className="faint sm" style={{margin:0}}>
              เลือกการสั่งการอย่างน้อย 1 ข้อ หรือพิมพ์ความเห็นอย่างน้อย 3 ตัวอักษร หรือแนบไฟล์อย่างน้อย 1 ไฟล์
            </div>
          )}
          {err && <div className="notice notice-danger" style={{margin:0,padding:'8px 12px',fontSize:13}}>{err}</div>}
          <div style={{display:'flex',gap:8,justifyContent:'flex-end',paddingTop:4}}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              {busy ? '…กำลังบันทึก' : '✓ ยืนยันเสร็จสิ้น'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------------- CaseMemosTab — รวมข้อความเกษียนทุกขั้นตอน ---------------- */
function CaseMemosTab({ caseId, refresh }) {
  const [memos, setMemos] = React.useState(null);
  const [err, setErr] = React.useState('');

  React.useEffect(() => {
    api.getCaseMemos(caseId).then(setMemos).catch(e => setErr(e.message));
  }, [caseId, refresh]);

  function fmtDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T'));
    if (isNaN(d)) return iso;
    const date = d.toLocaleDateString('th-TH', { day:'numeric', month:'long', year:'numeric' });
    const hh = String(d.getHours()).padStart(2,'0');
    const mm = String(d.getMinutes()).padStart(2,'0');
    return `${date} ${hh}:${mm} น.`;
  }
  const kindColor = (k) => k==='รับเรื่องเข้าระบบ' ? 'var(--info)'
    : (k==='ข้อสั่งการ ผอ.สำนัก' || k==='ข้อสั่งการ ผอ.กลุ่ม') ? 'var(--ok)' : 'var(--maroon)';

  if (err) return <div className="notice notice-danger"><Icon name="alert"/><div>{err}</div></div>;
  if (!memos) return <SkeletonRows rows={3} pad={0}/>;
  if (memos.length === 0) return <div className="muted sm" style={{padding:16,textAlign:'center'}}>ยังไม่มีการเกษียน</div>;

  return (
    <div>
      <h3 style={{fontSize:15,marginBottom:14}}>การเกษียนเรื่อง <span className="faint sm">({memos.length} รายการ)</span></h3>
      <div style={{display:'flex',flexDirection:'column'}}>
        {memos.map((m,i) => {
          const last = i === memos.length-1;
          return (
            <div key={i} style={{display:'flex',gap:0,position:'relative'}}>
              {/* dot + เส้น */}
              <div style={{display:'flex',flexDirection:'column',alignItems:'center',flexShrink:0,width:24}}>
                <div style={{width:13,height:13,borderRadius:'50%',background:kindColor(m.kind),border:'2px solid var(--surface)',boxShadow:'0 0 0 2px '+kindColor(m.kind),marginTop:5,zIndex:1}}/>
                {!last && <div style={{width:2,flex:1,minHeight:20,background:'var(--border)',opacity:.5}}/>}
              </div>
              {/* เนื้อหา */}
              <div style={{flex:1,paddingLeft:14,paddingBottom: last?0:18}}>
                <div className="vcenter" style={{gap:8,flexWrap:'wrap',marginBottom:3}}>
                  <span style={{fontWeight:700,fontSize:13,color:kindColor(m.kind)}}>{m.kind}</span>
                  {m.to_name && <span style={{fontSize:13,color:'var(--ink-2)'}}><span className="faint">→ ถึง</span> <b style={{fontWeight:600}}>{m.to_name}</b></span>}
                  {m.extra && <span className="badge badge-maroon code" style={{fontSize:11}}>{m.extra}</span>}
                  <span className="faint tiny">· {fmtDateTime(m.when)}</span>
                </div>
                <div className="vcenter" style={{gap:6,marginBottom:6}}>
                  <span style={{fontWeight:600,fontSize:13}}>{m.actor_name}</span>
                  {m.actor_title && <span className="faint sm">· {m.actor_title}</span>}
                </div>
                <div style={{fontSize:13.5,color:'var(--ink)',background:'var(--surface-2)',borderRadius:8,padding:'10px 14px',borderLeft:'3px solid '+kindColor(m.kind),whiteSpace:'pre-wrap',lineHeight:1.7}}>
                  {m.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- CaseTimeline — เส้นเวลาการดำเนินการ ---------------- */
/* ── ปรับ SLA เฉพาะเรื่อง (ค่าเริ่มต้นมาจากการตั้งค่า SLA ของระบบ) ── */
function CaseSlaModal({ c, cap = false, onClose, onSaved }) {
  const steps = c.steps || [];
  const [vals, setVals] = useState(() => {
    const v = {}; steps.forEach(s => { v[s.step_key] = String(s.days_allowed); }); return v;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState("");
  const num = k => parseInt(vals[k], 10);
  const maxOf = s => cap ? (s.days_default ?? s.days_allowed) : 3650;   // หัวหน้าธุรการ: ไม่เกินค่าระบบ
  const bad = steps.some(s => !(num(s.step_key) >= 1 && num(s.step_key) <= maxOf(s)));
  const total = steps.reduce((a, s) => a + (num(s.step_key) || 0), 0);
  const totalDef = steps.reduce((a, s) => a + (s.days_default ?? s.days_allowed), 0);
  const changed = steps.some(s => num(s.step_key) !== s.days_allowed);

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const ov = {}; steps.forEach(s => { ov[s.step_key] = num(s.step_key); });
      const full = await api.updateCase(c.id, { sla_override: ov });
      onSaved && onSaved(full); onClose();
    } catch (e) { setErr(e.message || "บันทึกไม่สำเร็จ"); }
    setBusy(false);
  };

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:620}}>
        <div className="modal-h">
          <h3 className="vcenter" style={{gap:8,margin:0,fontSize:17}}><Icon name="clock" style={{width:18,height:18,color:'var(--maroon)'}}/> ปรับ SLA ของเรื่อง {c.id}</h3>
          <button className="icon-btn" disabled={busy} onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:12}}>
          <div className="notice notice-info"><Icon name="info"/><div className="sm">
            ปกติเรื่องจะใช้ค่า SLA จาก "ตั้งค่า SLA" ของระบบ — ปรับเฉพาะเรื่องนี้ได้ที่นี่ (ไม่กระทบเรื่องอื่น)
            {cap && <><b>ปรับได้ไม่เกินค่าของระบบ</b> · </>}กด <b>คืนค่าระบบ</b> เพื่อกลับไปใช้ค่าเริ่มต้น · การปรับทุกครั้งบันทึกใน audit log
          </div></div>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          <table className="tbl" style={{fontSize:13.5}}>
            <thead><tr><th>ขั้นตอน</th><th style={{width:90,textAlign:'center'}}>ค่าระบบ</th><th style={{width:130,textAlign:'center'}}>เรื่องนี้ (วัน)</th><th style={{width:40}}></th></tr></thead>
            <tbody>{steps.map(s => {
              const def = s.days_default ?? s.days_allowed;
              const diff = num(s.step_key) !== def;
              return (
                <tr key={s.step_key}>
                  <td>{s.label}{s.ev_status === 'active' && <span className="badge badge-info" style={{marginLeft:6,fontSize:10}}>กำลังดำเนินการ</span>}{s.ev_status === 'done' && <span className="faint tiny" style={{marginLeft:6}}>เสร็จแล้ว</span>}</td>
                  <td className="tnum faint" style={{textAlign:'center'}}>{def}</td>
                  <td style={{textAlign:'center'}}>
                    <input className="input tnum" type="number" min={1} max={maxOf(s)} value={vals[s.step_key]}
                      onChange={e => setVals(v => ({ ...v, [s.step_key]: e.target.value }))}
                      style={{width:90,textAlign:'center',padding:'6px 8px',fontWeight:diff?700:400,borderColor:diff?'var(--maroon)':undefined}}/>
                  </td>
                  <td>{diff && <button className="icon-btn" title="คืนค่าระบบ" onClick={() => setVals(v => ({ ...v, [s.step_key]: String(def) }))}><Icon name="refresh" style={{width:14,height:14}}/></button>}</td>
                </tr>
              );
            })}</tbody>
            <tfoot><tr><td style={{fontWeight:600}}>รวม</td><td className="tnum faint" style={{textAlign:'center'}}>{totalDef}</td><td className="tnum" style={{textAlign:'center',fontWeight:700}}>{total}</td><td/></tr></tfoot>
          </table>
        </div>
        <div className="modal-f">
          <button className="btn btn-ghost" disabled={busy} onClick={() => { const v = {}; steps.forEach(s => { v[s.step_key] = String(s.days_default ?? s.days_allowed); }); setVals(v); }}>คืนค่าระบบทั้งหมด</button>
          <span style={{flex:1}}/>
          <button className="btn btn-outline" disabled={busy} onClick={onClose}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={busy || bad || !changed} onClick={save}><Icon name="check" style={{width:15,height:15}}/> {busy ? 'กำลังบันทึก…' : 'บันทึก SLA'}</button>
        </div>
      </div>
    </div>
  );
}

/* ชื่อผู้ดำรงตำแหน่งที่ชื่อขั้นตอนอ้างถึง (ผอ.สำนัก / ผอ.กลุ่ม / นิติกร / หัวหน้าธุรการ / เจ้าหน้าที่) */
function stepPersonName(label, pp) {
  if (!pp || !label) return null;
  const l = String(label);
  if (/เจ้าหน้าที่ธุรการ|ดำเนินการตามข้อสั่งการ/.test(l)) return pp.clerk || null;
  if (/ผอ\.?\s*สำนัก|ผู้อำนวยการสำนัก|ผู้บังคับบัญชา|ออกคำสั่ง|สั่งการ/.test(l)) return pp.dir_admin || null;
  if (/ผอ\.?\s*กลุ่ม|ผู้อำนวยการกลุ่ม|หัวหน้ากลุ่ม/.test(l)) return pp.group_leader || null;
  if (/นิติกร|ตรวจข้อเท็จจริง|สอบสวน/.test(l)) return pp.lawyer || null;
  if (/หัวหน้าธุรการ/.test(l)) return pp.head_secretary || null;
  if (/^รับเรื่อง/.test(l)) return pp.head_secretary || null;
  return null;
}

function CaseTimeline({ steps = [], onRefresh, canEdit, canEditStep, role, people }) {
  // canEditStep(step_key) → bool ต่อขั้น; ถ้าไม่ส่งมา ใช้ canEdit รวม
  const canDo = (stepKey) => canEditStep ? canEditStep(stepKey) : !!canEdit;
  const isDirAdmin = role === 'dir_admin' || role === 'admin';
  const [busy,      setBusy]      = React.useState(null);
  const [editing,   setEditing]   = React.useState(null);
  const [doneModal, setDoneModal] = React.useState(null);
  const [pdfModal,  setPdfModal]  = React.useState(null); // {url, filename}

  const C = { g:'var(--ok)', a:'var(--warn)', r:'var(--danger)' };

  function thShortDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    const date = d.toLocaleDateString('th-TH', { day:'numeric', month:'short' });
    const hasTime = iso.includes('T') || (iso.length > 10 && iso.includes(' '));
    if (!hasTime) return date;
    const hh = String(d.getHours()).padStart(2,'0');
    const mm = String(d.getMinutes()).padStart(2,'0');
    return `${date} ${hh}:${mm}`;
  }

  async function ensureEvent(s, ev_status) {
    if (s.event_id) return s.event_id;
    const created = await api.createEvent({ case_id: s._case_id, step_key: s.step_key, ev_status });
    return created.id;
  }

  async function markStatus(s, st) {
    if (busy) return;
    // กด "เสร็จแล้ว" → เปิด modal ขอ note/file ก่อน
    if (st === 'done') { setDoneModal(s); return; }
    setBusy(s.step_key + ':' + st);
    try {
      if (s.event_id) {
        await api.updateEvent(s.event_id, { ev_status: st });
      } else {
        await api.createEvent({ case_id: s._case_id, step_key: s.step_key, ev_status: st });
      }
      await onRefresh();
    } catch(e) { alert(e.message); }
    setBusy(null);
  }

  async function confirmDone(s, { note, file, orderItems }) {
    // 1. เตรียม event_id (สร้างถ้าไม่มี)
    let eid = s.event_id;
    if (!eid) {
      const created = await api.createEvent({ case_id: s._case_id, step_key: s.step_key, ev_status: 'active' });
      eid = created.id;
    }
    // 2. อัปโหลดไฟล์ก่อน (ถ้ามี)
    let attachFields = {};
    if (file) {
      const uploaded = await api.uploadEventFile(eid, file);
      attachFields = {
        attachment_name: uploaded.attachment_name,
        attachment_path: uploaded.attachment_path,
        attachment_size: uploaded.attachment_size,
        _has_file: true,
      };
    }
    // 3. mark done พร้อม detail + attachment info + รายการคำสั่ง
    await api.updateEvent(eid, {
      ev_status: 'done',
      detail: note || null,
      ...(orderItems !== undefined ? { order_items: orderItems } : {}),
      ...attachFields,
    });
    await onRefresh();
  }

  async function saveDate(s, field, value) {
    if (busy) return;
    setBusy(s.step_key + ':' + field);
    try {
      const eid = await ensureEvent(s, 'active');
      await api.updateEvent(eid, { [field]: value || null });
      await onRefresh();
    } catch(e) { alert(e.message); }
    setBusy(null);
    setEditing(null);
  }

  function InlineDatePicker({ s, field }) {
    const val  = s[field] || '';
    const isMe = editing?.key === s.step_key && editing?.field === field;
    const eid  = `idf-${s.step_key}-${field}`;
    if (isMe) return (
      <span className="vcenter" style={{gap:4}}>
        <input type="date" className="input" id={eid}
          style={{padding:'2px 7px',fontSize:12,width:136}}
          defaultValue={val || new Date().toISOString().slice(0,10)}
          onKeyDown={e2=>{
            if(e2.key==='Enter') saveDate(s, field, e2.target.value);
            if(e2.key==='Escape') setEditing(null);
          }} autoFocus/>
        <button className="btn btn-sm btn-primary" style={{padding:'2px 8px',fontSize:11}}
          onClick={()=>{ const el=document.getElementById(eid); if(el) saveDate(s,field,el.value); }}>
          ตกลง</button>
        <button className="btn btn-sm btn-ghost" style={{padding:'2px 6px',fontSize:11}}
          onClick={()=>setEditing(null)}>✕</button>
      </span>
    );
    return (
      <button className="btn btn-ghost btn-sm"
        style={{fontSize:11,padding:'1px 6px',gap:3,color:val?'var(--ink)':'var(--ink-3)'}}
        onClick={()=>setEditing({ key:s.step_key, field })}>
        <Icon name="calendar" style={{width:10,height:10}}/>
        {val ? thShortDate(val) : 'บันทึกวัน'}
      </button>
    );
  }

  if (!steps.length) return (
    <div className="muted sm" style={{padding:16}}>ยังไม่มีข้อมูลขั้นตอน</div>
  );

  const timeline = (
    <div style={{padding:'4px 0'}}>
      {steps.map((s, i) => {
        const isDone    = s.ev_status === 'done';
        const isActive  = s.ev_status === 'active';
        const isPending = !isDone && !isActive;
        const color     = s.step_sla ? C[s.step_sla] : 'var(--ink-3)';
        const isLast    = i === steps.length - 1;

        /* แถบกรอบเวลา */
        const pct = s.days_used !== null
          ? Math.min(100, Math.round(s.days_used / s.days_allowed * 100))
          : 0;

        return (
          <div key={s.step_key} style={{display:'flex',gap:0,position:'relative'}}>
            {/* ── คอลัมน์วันที่ ── */}
            <div style={{width:72,flexShrink:0,textAlign:'right',paddingRight:12,paddingTop:2}}>
              {isDone && s.completed_at
                ? <span className="tnum" style={{fontSize:12,color:'var(--ok)',fontWeight:600}}>{thShortDate(s.completed_at)}</span>
                : isActive && s.started_at
                ? <span className="tnum" style={{fontSize:12,color:'var(--info)',fontWeight:600}}>{thShortDate(s.started_at)}</span>
                : <span style={{fontSize:11,color:'var(--ink-3)'}}>—</span>}
            </div>

            {/* ── dot + เส้นแนวตั้ง ── */}
            <div style={{display:'flex',flexDirection:'column',alignItems:'center',flexShrink:0,width:28}}>
              <div style={{
                width:20,height:20,borderRadius:'50%',flexShrink:0,zIndex:1,
                display:'grid',placeItems:'center',
                background: isDone ? 'var(--ok)' : isActive ? 'var(--info)' : 'var(--surface-2)',
                border: `2px solid ${isDone ? 'var(--ok)' : isActive ? 'var(--info)' : 'var(--border)'}`,
                transition:'all .2s',
              }}>
                {(isDone || isActive)
                  ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"><path d="M20 6L9 17l-5-5"/></svg>
                  : <div style={{width:6,height:6,borderRadius:'50%',background:'var(--border)'}}/>}
              </div>
              {!isLast && (
                <div style={{
                  width:2,flex:1,minHeight:16,
                  background: isDone ? 'var(--ok)' : 'var(--border)',
                  opacity: isDone ? 0.5 : 0.4,
                }}/>
              )}
            </div>

            {/* ── เนื้อหา ── */}
            <div style={{flex:1,paddingLeft:12,paddingBottom: isLast ? 0 : 16,paddingTop:1}}>
              {/* แถว 1: ชื่อขั้นตอน + badge */}
              <div className="between" style={{alignItems:'center',gap:8,flexWrap:'wrap'}}>
                <span style={{
                  fontWeight: isActive ? 700 : isDone ? 500 : 400,
                  fontSize:14,
                  color: isPending ? 'var(--ink-3)' : 'var(--ink)',
                }}>
                  {s.label}
                  {stepPersonName(s.label, people) && <span style={{fontWeight:400,color:'var(--ink-3)',fontSize:13}}> · {stepPersonName(s.label, people)}</span>}
                </span>

                <div className="vcenter" style={{gap:6}}>
                  {/* กรอบเวลา */}
                  <span style={{fontSize:11,color:s.days_custom?'var(--maroon)':'var(--ink-3)',fontWeight:s.days_custom?700:400}}
                    title={s.days_custom ? `ปรับเฉพาะเรื่อง (ค่าระบบ ${s.days_default} วัน)` : 'ค่าเริ่มต้นของระบบ'}>
                    {s.days_allowed} วัน{s.days_custom ? ' *' : ''}
                  </span>

                  {/* badge สถานะ SLA */}
                  {isDone && s.step_sla && (
                    <span style={{fontSize:11,fontWeight:600,
                      color:C[s.step_sla],
                      background:`color-mix(in srgb,${C[s.step_sla]} 12%,transparent)`,
                      padding:'1px 8px',borderRadius:10}}>
                      {s.step_sla==='g' ? '✓ ทันกำหนด' : s.step_sla==='a' ? '⚠ ใกล้ครบ' : '✕ เกินกำหนด'}
                    </span>
                  )}
                  {isActive && (
                    <span style={{fontSize:11,fontWeight:600,
                      color: s.step_sla ? C[s.step_sla] : 'var(--info)',
                      background: `color-mix(in srgb,${s.step_sla ? C[s.step_sla] : 'var(--info)'} 12%,transparent)`,
                      padding:'1px 8px',borderRadius:10}}>
                      {s.days_remain !== null
                        ? s.days_remain >= 0 ? `⏱ เหลือ ${s.days_remain} วัน` : `🔴 เกิน ${Math.abs(s.days_remain)} วัน`
                        : '⏱ กำลังดำเนินการ'}
                    </span>
                  )}
                  {isPending && (
                    <span style={{fontSize:11,color:'var(--ink-3)',
                      padding:'1px 8px',borderRadius:10,
                      border:'1px solid var(--border)'}}>
                      รอดำเนินการ
                    </span>
                  )}
                </div>
              </div>

              {/* แถว 2: ผู้ดำเนินการ + วันที่ */}
              {(s.actor || s.started_at || s.completed_at) && (
                <div className="vcenter" style={{gap:10,marginTop:3,flexWrap:'wrap'}}>
                  {s.actor && <span style={{fontSize:12,color:'var(--ink-2)'}}>{s.actor}</span>}
                  {s.started_at && !isDone && (
                    <span className="vcenter" style={{gap:3,fontSize:11,color:'var(--ink-3)'}}>
                      <Icon name="calendar" style={{width:10,height:10}}/> เริ่ม {thShortDate(s.started_at)}
                    </span>
                  )}
                  {isDone && s.started_at && s.completed_at && (
                    <span style={{fontSize:11,color:'var(--ink-3)'}}>
                      {thShortDate(s.started_at)} → {thShortDate(s.completed_at)}
                      {s.days_used !== null && ` (${s.days_used} วัน)`}
                    </span>
                  )}
                </div>
              )}

              {/* progress bar (active เท่านั้น) */}
              {isActive && s.days_used !== null && (
                <div style={{marginTop:6}}>
                  <div style={{height:4,borderRadius:2,background:'var(--border)',overflow:'hidden'}}>
                    <div style={{
                      height:'100%',
                      width: pct + '%',
                      background: s.step_sla ? C[s.step_sla] : 'var(--info)',
                      borderRadius:2,
                      transition:'width .4s',
                    }}/>
                  </div>
                  <div style={{fontSize:10,color:'var(--ink-3)',marginTop:2}}>
                    ใช้ไป {s.days_used} จาก {s.days_allowed} วัน ({pct}%)
                  </div>
                </div>
              )}

              {/* ปุ่ม + inline date (สิทธิ์ต่อขั้นตอน) */}
              {canDo(s.step_key) && (() => {
                // ขั้นก่อนหน้าต้องเสร็จก่อนจึงเริ่มได้ — ยกเว้น dir_admin ออกคำสั่ง (order) ข้ามได้
                const prevDone = i === 0 || steps[i-1].ev_status === 'done';
                const canStart = prevDone || ((s.step_key === 'order' || s.step_key === 'ga_order') && isDirAdmin);
                return (
                <div className="vcenter" style={{gap:6,marginTop:6,flexWrap:'wrap'}}>
                  {!isDone && !isActive && (
                    canStart
                      ? <button className="btn btn-sm"
                          style={{fontSize:11,padding:'2px 10px',background:'var(--info)',color:'#fff',borderRadius:6}}
                          disabled={!!busy} onClick={()=>markStatus(s,'active')}>
                          {busy===s.step_key+':active' ? '…' : '▶ เริ่ม'}
                        </button>
                      : <span className="vcenter" style={{fontSize:11,color:'var(--ink-3)',gap:4}}>
                          <Icon name="lock" style={{width:11,height:11}}/> รอขั้นตอนก่อนหน้า
                        </span>
                  )}
                  {isActive && (
                    <>
                      <button className="btn btn-sm btn-primary"
                        style={{fontSize:11,padding:'2px 10px',borderRadius:6}}
                        disabled={!!busy} onClick={()=>setDoneModal(s)}>
                        {busy===s.step_key+':done' ? '…' : '✓ เสร็จแล้ว'}
                      </button>
                      <span style={{fontSize:11,color:'var(--ink-3)'}}>เสร็จวันที่</span>
                      <InlineDatePicker s={s} field="completed_at"/>
                    </>
                  )}
                  {isDone && (
                    <button className="btn btn-sm btn-ghost"
                      style={{fontSize:11,padding:'2px 8px',color:(s.step_key==='order'||s.step_key==='ga_order')?'var(--danger)':undefined}}
                      disabled={!!busy} onClick={()=>markStatus(s,'active')}>
                      {(s.step_key==='order'||s.step_key==='ga_order') ? '↩ ยกเลิกคำสั่ง' : '↩ ย้อนกลับ'}
                    </button>
                  )}
                  {/* บันทึกวันเริ่มย้อนหลัง */}
                  {(isActive || isDone) && (
                    <span className="vcenter" style={{gap:3,fontSize:11,color:'var(--ink-3)'}}>
                      เริ่ม <InlineDatePicker s={s} field="started_at"/>
                    </span>
                  )}
                </div>
                );
              })()}

              {/* รายการคำสั่งที่เลือก (ขั้นออกคำสั่ง) */}
              {Array.isArray(s.order_items) && s.order_items.length > 0 && (
                <div style={{marginTop:6,display:'flex',flexDirection:'column',gap:3}}>
                  {s.order_items.map((it,idx)=>(
                    <div key={idx} className="vcenter" style={{gap:6,fontSize:12,color:'var(--ink)'}}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--ok)" strokeWidth="3" strokeLinecap="round"><path d="M20 6L9 17l-5-5"/></svg>
                      <span>{it}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* note + attachment ที่บันทึกไว้ */}
              {(s.detail || s.attachment_name) && (
                <div style={{marginTop:6,display:'flex',flexDirection:'column',gap:4}}>
                  {s.detail && (
                    <div style={{fontSize:12,color:'var(--ink-2)',background:'var(--surface-2)',borderRadius:6,padding:'5px 10px',borderLeft:'3px solid var(--maroon)'}}>
                      {s.detail}
                    </div>
                  )}
                  {s.attachment_name && s.event_id && (
                    <button
                      onClick={() => {
                        const base = (window.__APP_BASE__ || '').replace(/\/$/, '');
                        setPdfModal({
                          url:      base + '/api/file.php?event=' + s.event_id + '&inline=1',
                          filename: s.attachment_name,
                        });
                      }}
                      style={{
                        display:'flex', alignItems:'center', gap:6,
                        background:'none', border:'none', cursor:'pointer',
                        padding:'4px 8px', borderRadius:6, fontSize:12,
                        color:'var(--info)', textAlign:'left',
                        transition:'background .15s',
                      }}
                      onMouseEnter={e=>e.currentTarget.style.background='var(--surface-2)'}
                      onMouseLeave={e=>e.currentTarget.style.background='none'}
                    >
                      <Icon name="file" style={{width:13,height:13,color:'var(--danger)',flexShrink:0}}/>
                      <span style={{textDecoration:'underline',textUnderlineOffset:2}}>{s.attachment_name}</span>
                      {s.attachment_size && <span style={{color:'var(--ink-3)',textDecoration:'none'}}>({s.attachment_size})</span>}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      {timeline}
      {doneModal && (
        <StepDoneModal
          step={doneModal}
          onConfirm={(payload) => confirmDone(doneModal, payload)}
          onClose={() => setDoneModal(null)}
        />
      )}
      {pdfModal && (
        <PdfModal
          url={pdfModal.url}
          filename={pdfModal.filename}
          onClose={() => setPdfModal(null)}
        />
      )}
    </>
  );
}

/* ---------------- รายละเอียดสำนวน ---------------- */
/* ---------- modal ยืนยันลบสำนวน ---------- */
function DeleteCaseModal({ c, onDeleted, onClose }) {
  const [input, setInput]   = useState('');
  const [busy, setBusy]     = useState(false);
  const [err, setErr]       = useState('');
  const confirmTarget = (c.reg && c.reg.trim() && c.reg !== '—') ? c.reg.trim() : c.id;
  const match = input.trim() === confirmTarget;

  const doDelete = async () => {
    if (!match) return;
    setBusy(true); setErr('');
    try {
      await apiFetch('/api/cases.php?id=' + c.id, {
        method: 'DELETE',
        body: JSON.stringify({ confirm_reg: input.trim() }),
      });
      onDeleted(c.id);
    } catch(e) { setErr(e.message); setBusy(false); }
  };

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:300,padding:24}}>
      <div style={{background:'var(--surface)',borderRadius:12,boxShadow:'0 8px 40px rgba(0,0,0,.4)',width:'100%',maxWidth:440,display:'flex',flexDirection:'column'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'20px 24px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',gap:12}}>
          <Icon name="alert" style={{width:22,height:22,color:'var(--danger)',flexShrink:0}}/>
          <h3 style={{margin:0,fontSize:17,color:'var(--danger)'}}>ลบสำนวนออกจากระบบ</h3>
        </div>
        <div style={{padding:'20px 24px',display:'flex',flexDirection:'column',gap:14}}>
          <div style={{background:'rgba(200,30,30,.08)',border:'1px solid rgba(200,30,30,.25)',borderRadius:8,padding:'12px 14px',fontSize:14,lineHeight:1.6}}>
            <b>คำเตือน:</b> การลบสำนวนไม่สามารถย้อนกลับได้ ข้อมูล ไทม์ไลน์ และไฟล์แนบทั้งหมดจะถูกลบถาวร
          </div>
          <div style={{fontSize:14}}>
            <div style={{marginBottom:4}}>สำนวน: <b>{c.id}</b></div>
            <div style={{marginBottom:14}}>เรื่อง: <span className="muted">{c.subject}</span></div>
            <label style={{display:'block',marginBottom:6,fontWeight:500}}>
              พิมพ์ <b style={{color:'var(--danger)'}}>{confirmTarget}</b> เพื่อยืนยัน
            </label>
            <input className="input" autoFocus value={input} onChange={e=>setInput(e.target.value)}
              placeholder={confirmTarget} onKeyDown={e=>e.key==='Enter' && match && doDelete()}
              style={{borderColor: input && !match ? 'var(--danger)' : ''}}/>
            {input && !match && <div style={{fontSize:12,color:'var(--danger)',marginTop:4}}>เลขรับไม่ตรง</div>}
          </div>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          <div className="btn-row" style={{marginTop:4}}>
            <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
            <button className="btn" style={{background:'var(--danger)',color:'#fff',opacity:match?1:0.45,cursor:match?'pointer':'not-allowed'}}
              disabled={!match||busy} onClick={doDelete}>
              {busy ? <LoadingSpinner/> : <><Icon name="x" style={{width:14,height:14}}/> ลบสำนวน</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---- ยืนยันก่อนเวียนหนังสือจากสำนวน (แจ้งเตือนผู้ใช้ทุกคน) ---- */
function CirculateCaseModal({ c, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState("");
  const [result, setResult] = useState(null);
  const secret = c.cls && c.cls !== 'public';
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await api.createCircular({ case_id: c.id }); setResult(r); }
    catch (e) { setErr(e.message || "เกิดข้อผิดพลาด"); }
    setBusy(false);
  };
  const rows = [
    ['รหัสสำนวน', <b className="code">{c.id}</b>],
    ['หัวข้อเรื่อง', <b>{c.subject}</b>],
    ['ช่องทาง / หน่วยงานที่ส่ง', c.channel || '—'],
    ['หน่วยงานที่เกี่ยวข้อง', c.agency || '—'],
    ['ระดับความเร่งด่วน', c.priority || 'ปกติ'],
    ['ชั้นความลับ', (CLASS[c.cls] || CLASS.public).l],
    ['ไฟล์แนบ', (c.files || []).length ? (c.files || []).map(f => <div key={f.id || f.sn} className="sm">{f.n}</div>) : <span className="faint">ไม่มี</span>],
    ['ผู้รับ', <b>ผู้ใช้ทุกคนในระบบ</b>],
  ];
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:620}}>
        <div className="modal-h">
          <div className="vcenter" style={{gap:8}}><Icon name="send" style={{width:18,height:18,color:'var(--maroon)'}}/>
            <h3 style={{fontSize:17}}>{result ? 'เวียนหนังสือเรียบร้อย' : 'ยืนยันเวียนหนังสือเรื่องนี้'}</h3></div>
          <button className="icon-btn" disabled={busy} onClick={result ? () => onDone(result) : onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
          {result ? (
            <div className="notice notice-ok"><Icon name="checkCircle"/><div>แจ้งเตือนผู้ใช้ {result.notified} คนแล้ว · ทุกคนเปิดดูเรื่องนี้ได้ที่เมนู "หนังสือเวียน"</div></div>
          ) : <>
            <div className="notice notice-warn"><Icon name="send"/><div>ระบบจะส่งแจ้งเตือนถึง<b>ผู้ใช้ทุกคน</b> และทุกคนเปิดดูรายละเอียดและไฟล์แนบของเรื่องนี้ได้ · เวียนได้ครั้งเดียวต่อเรื่อง</div></div>
            {secret && <div className="notice notice-err"><Icon name="lock"/><div>เรื่องนี้เป็นชั้น<b>{(CLASS[c.cls] || CLASS.public).l}</b> — การเวียนจะเปิดเผยให้ผู้ใช้ทุกคนเห็น กรุณาตรวจสอบก่อนยืนยัน</div></div>}
            <table className="table" style={{fontSize:14}}><tbody>
              {rows.map(([k, v]) => <tr key={k}><td className="muted" style={{width:'36%',verticalAlign:'top'}}>{k}</td><td style={{wordBreak:'break-word'}}>{v}</td></tr>)}
            </tbody></table>
            {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          </>}
        </div>
        <div className="modal-f">
          {result
            ? <button className="btn btn-primary" onClick={() => onDone(result)}>ปิด</button>
            : <>
                <button className="btn btn-ghost" disabled={busy} onClick={onClose}>ยกเลิก</button>
                <button className="btn btn-primary" disabled={busy} onClick={go}>
                  <Icon name="send" style={{width:15,height:15}}/> {busy ? 'กำลังเวียน…' : 'ยืนยันเวียนหนังสือ'}
                </button>
              </>}
        </div>
      </div>
    </div>
  );
}

function CaseDetail({ cid, cases, officers, back, updateCase, role, currentUser, onCaseDeleted, onRefresh, onOpenCase }) {
  const [c, setC] = useState(() => cases.find(x=>x.id===cid) || null);
  const [tab, setTab] = useState("memos");
  const [assign, setAssign] = useState(false);
  const [assignLawyer, setAssignLawyer] = useState(false);
  const [sendLawyer, setSendLawyer] = useState(false);
  const [forwardGroup, setForwardGroup] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showCirculate, setShowCirculate] = useState(false);
  const [showSla, setShowSla] = useState(false);
  const canEditSla = ['admin', 'dir_legal','dir_legal2','dir_legal3', 'head_secretary'].includes(role);
  const [showPropose, setShowPropose] = useState(false);
  const [markingAssign, setMarkingAssign] = useState(false);
  const [showAssignDone, setShowAssignDone] = useState(false);
  const [confirmAssignDone, setConfirmAssignDone] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [genReportOpen, setGenReportOpen] = useState(false);
  const [genSendOpen, setGenSendOpen] = useState(false);
  const [sendReportOpen, setSendReportOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [forwardUpOpen, setForwardUpOpen] = useState(false);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [clerkForwardOpen, setClerkForwardOpen] = useState(false);
  const [viewReportOpen, setViewReportOpen] = useState(false);
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const [hsArchiveOpen, setHsArchiveOpen] = useState(false);
  const [hsReopenOpen, setHsReopenOpen] = useState(false);
  const [sendLetterOpen, setSendLetterOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [caseProposal, setCaseProposal] = useState(null); // ข้อเสนอรอพิจารณาของเรื่องนี้ (dir_admin)
  const [pdfModal, setPdfModal] = useState(null); // {url, filename}
  const [signFile, setSignFile] = useState(null);  // ลงนามในไฟล์ (ทดลอง) — {...file, _step} เมื่อลงนามตามคำขอ
  const [signReq, setSignReq] = useState(null);    // ขอให้ลงนามต่อกันหลายคน (ทดลอง — ระยะ 2)
  const [signReqKey, setSignReqKey] = useState(0);
  const [splitBusy, setSplitBusy] = useState(false); // แยกเรื่องย่อยของกลุ่มร่วมดำเนินการ
  const [bossMode, setBossMode] = useState(null);   // ผอ.สำนัก: 'external' | 'return'
  const [extAct, setExtAct] = useState(null);       // หัวหน้าธุรการ: 'dispatch' | 'sign' | 'return'
  const [memosVersion, setMemosVersion] = useState(0); // bump เพื่อให้แท็บการเกษียน refetch
  const bumpMemos = () => setMemosVersion(v => v + 1);
  const [loading, setLoading] = useState(!c || !(c.events));

  // ดึงข้อเสนอรอพิจารณาของเรื่องนี้ (สำหรับ ผอ.สำนัก อนุมัติ/แก้ไข)
  useEffect(() => {
    if (role === 'dir_admin' || role === 'admin') {
      api.getAssignProposals(cid).then(rows => setCaseProposal((rows && rows[0]) || null)).catch(() => setCaseProposal(null));
    }
  }, [cid, role]);

  useEffect(() => {
    if (!c || !c.events) {
      setLoading(true);
      api.getCase(cid).then(full => { setC(full); setLoading(false); }).catch(() => setLoading(false));
    }
  }, [cid]);

  if (loading) return <PageSkeleton stats={false} rows={5}/>;
  if (!c) return null;
  const o = officerById(officers, c.assignee);
  const canAssign = role==="officer" || isDirLegal(role) || role==="dir_admin" || role==="admin";
  const isHeadSec = role==="head_secretary";
  // ผู้ดูเป็นนิติกรผู้ดำเนินการของเรื่องนี้หรือไม่ → ไม่มีอำนาจมอบหมายนิติกรคนอื่น
  const myOid          = currentUser?.officer_id ? String(currentUser.officer_id) : null;
  const viewerIsLawyer = myOid && myOid === String(c.lawyer);
  const viewerIsClerk  = myOid && myOid === String(c.assignee);
  // สายงานของเรื่อง: general = กลุ่มบริหารทั่วไป (หัวหน้ากลุ่ม = หัวหน้าธุรการ ไม่เกี่ยวข้องกับนิติกร)
  const isGeneral    = c.work_track === 'general';
  const kAssign      = isGeneral ? 'ga_assign'       : 'assign';
  const kInvestigate = isGeneral ? 'ga_execute'      : 'investigate';
  const kBoss        = isGeneral ? 'ga_propose_boss' : 'propose_boss';
  const kOrder       = isGeneral ? 'ga_order'        : 'order';
  const leadTitle    = isGeneral ? 'หัวหน้าธุรการ'      : 'ผอ.กลุ่ม';
  const workerTitle  = isGeneral ? 'เจ้าหน้าที่ธุรการ'   : 'นิติกร';
  // หัวหน้ากลุ่มของสายเรื่องนี้ (สาย general = head_secretary ทำหน้าที่แทน ผอ.กลุ่ม)
  // ผอ.กลุ่มที่ผูกกลุ่มแล้ว จัดการได้เฉพาะเรื่องของกลุ่มตน (กลุ่มร่วมดำเนินการ → ใช้เรื่องย่อยของกลุ่มตน)
  const myLeadGroups = (currentUser?.leader_groups || []).map(g => g.name);
  const isGroupLead  = role==="admin" || (isGeneral && role==="head_secretary")
    || (isDirLegal(role) && (!myLeadGroups.length || myLeadGroups.includes(c.assigned_group)));
  // กลุ่มร่วมดำเนินการที่ผู้ใช้เป็น ผอ.กลุ่ม (ไม่ใช่กลุ่มหลักของเรื่องนี้)
  const myCoGroups   = c.parent_case_id ? [] : (c.co_groups || []).filter(g => myLeadGroups.includes(g) && g !== c.assigned_group);
  const childOf      = (g) => (c.children || []).find(k => k.assigned_group === g);
  const doCoSplit = async (g) => {
    setSplitBusy(true);
    try {
      const r = await api.caseReport({ action:'co_split', case_id:c.id, group:g });
      if (onRefresh) await onRefresh();
      const kid = (r.ids || [])[0];
      if (kid && onOpenCase) onOpenCase(kid); else setC(await api.getCase(c.id));
    } catch(e) { alert(e.message); }
    setSplitBusy(false);
  };
  // สถานะขั้น SLA (ใช้คุมปุ่มสายรายงาน)
  const stepStatus = (k) => (c.steps||[]).find(s=>s.step_key===k)?.ev_status || 'pending';
  const investigateDone   = stepStatus(kInvestigate) === 'done';
  const proposeBossStarted = stepStatus(kBoss) !== 'pending';
  const orderDone          = stepStatus(kOrder) === 'done';

  // เริ่มขั้น "ออกคำสั่ง/สั่งการ" อัตโนมัติ (เมื่อ ผอ.สำนัก เปิดดูรายงาน)
  const ensureOrderStarted = async () => {
    if (stepStatus(kOrder) !== 'pending') return;
    try {
      const s = (c.steps||[]).find(x=>x.step_key===kOrder);
      if (s?.event_id) await api.updateEvent(s.event_id, { ev_status:'active' });
      else             await api.createEvent({ case_id:c.id, step_key:kOrder, ev_status:'active' });
      const fresh = await api.getCase(c.id); setC(fresh);
    } catch(e) {}
  };
  // ความคืบหน้าตามไทม์ไลน์ SLA (สัดส่วนขั้นที่เสร็จแล้ว)
  const _totalSteps = (c.steps||[]).length;
  const _doneSteps  = (c.steps||[]).filter(s=>s.ev_status==='done').length;
  const slaProgress = c.status==='closed' ? 100 : (_totalSteps ? Math.round(_doneSteps/_totalSteps*100) : (c.progress||0));

  // สิทธิ์กดปุ่ม เริ่ม/เสร็จแล้ว ต่อขั้นตอน SLA
  const canEditStep = (stepKey) => {
    if (role === 'admin') return true; // admin จัดการได้ทุกขั้น
    // เรื่องปิดแล้ว (dir_admin ออกคำสั่งเสร็จสิ้น) → ล็อกการแก้ไข
    // เฉพาะ dir_admin เท่านั้นที่ยกเลิกคำสั่ง (order) เพื่อเปิดให้แก้ไขใหม่ได้
    if (c.status === 'closed') {
      return role === 'dir_admin' && (stepKey === 'order' || stepKey === 'ga_order');
    }
    switch (stepKey) {
      case 'receive':       // รับเรื่อง
      case 'propose_dir':   // เสนอ ผอ.สำนัก
        return role === 'head_secretary';
      case 'assign':        // มอบหมายนิติกร
      case 'ga_assign':     // มอบหมายเจ้าหน้าที่ธุรการ
        return role === 'dir_admin' || viewerIsClerk || (stepKey==='ga_assign' && role==='head_secretary');
      case 'investigate':   // ตรวจสอบข้อเท็จจริง
      case 'ga_execute':    // ดำเนินการตามข้อสั่งการ
        return viewerIsLawyer;
      case 'propose_boss':  // เสนอผู้บังคับบัญชา
        return viewerIsClerk;
      case 'ga_propose_boss':
        return role === 'head_secretary';
      case 'order':         // ออกคำสั่ง
      case 'ga_order':      // สั่งการ (สายบริหารทั่วไป)
        return role === 'dir_admin';
      default:
        return false;
    }
  };

  return (
    <div className="fade-in">
      <button className="btn btn-ghost btn-sm" onClick={back} style={{marginBottom:12}}><Icon name="chevL" style={{width:16,height:16}}/> กลับรายการ</button>

      <div className="between" style={{alignItems:"flex-start",gap:18,flexWrap:"wrap",marginBottom:18}}>
        <div style={{maxWidth:680}}>
          <div className="vcenter" style={{gap:10,marginBottom:8}}>
            <span className="code" style={{fontSize:16}}>{c.id}</span>
            <span className="faint">·</span>
            <span className="muted sm">เลขรับ {c.reg}</span>
            <StatusBadge s={c.status} full/>
          </div>
          <h1 style={{fontSize:22,lineHeight:1.45}}>{c.subject}</h1>
          {c.origin_case_id && <div className="vcenter" style={{gap:6,marginTop:8,padding:'6px 12px',background:'var(--surface-2)',borderRadius:8,fontSize:13,display:'inline-flex'}}>
            <Icon name="flag" style={{width:14,height:14,color:'var(--maroon)'}}/>
            <span>เรื่องสืบเนื่องจาก <span className="code" style={{cursor:'pointer',color:'var(--maroon)'}} onClick={()=>onOpenCase && onOpenCase(c.origin_case_id)}>{c.origin_case_id}</span>{c.origin_subject ? ` — ${c.origin_subject}` : ''} (ดำเนินการเสร็จแล้ว)</span>
          </div>}
          {c.parent_case_id && <div className="vcenter" style={{gap:6,marginTop:8,padding:'6px 12px',background:'var(--surface-2)',borderRadius:8,fontSize:13,display:'inline-flex',flexWrap:'wrap'}}>
            <Icon name="users" style={{width:14,height:14,color:'var(--maroon)'}}/>
            <span>เรื่องของกลุ่มร่วมดำเนินการ — แยกจากเรื่องหลัก <span className="code" style={{cursor:'pointer',color:'var(--maroon)'}} onClick={()=>onOpenCase && onOpenCase(c.parent_case_id)}>{c.parent_case_id}</span>{c.parent_group ? ` (กลุ่มหลัก: ${c.parent_group})` : ''} · ดำเนินการแยกเป็นอิสระ รายงานตรงถึง ผอ.สำนัก</span>
          </div>}
          {myCoGroups.map(g => { const k = childOf(g); return (
            <div key={g} className="vcenter between" style={{gap:10,marginTop:8,padding:'8px 12px',background:'var(--info-soft, var(--surface-2))',border:'1px solid var(--line)',borderRadius:8,fontSize:13,flexWrap:'wrap'}}>
              <span className="vcenter" style={{gap:6}}><Icon name="users" style={{width:14,height:14,color:'var(--maroon)'}}/>
                กลุ่มของท่าน (<b>{g}</b>) เป็นกลุ่มร่วมดำเนินการ — มอบหมายนิติกรและรายงานผลจากเรื่องของกลุ่มท่านเอง</span>
              {k ? <button className="btn btn-primary btn-sm" onClick={()=>onOpenCase && onOpenCase(k.id)}>เปิดเรื่องของกลุ่ม ({k.id})</button>
                 : <button className="btn btn-primary btn-sm" disabled={splitBusy} onClick={()=>doCoSplit(g)}>{splitBusy ? 'กำลังสร้าง…' : 'แยกเป็นเรื่องของกลุ่ม'}</button>}
            </div>); })}
          <div className="vcenter" style={{gap:8,marginTop:16,flexWrap:"wrap"}}>
            <PriBadge p={c.priority} full/>
            <span className="badge badge-maroon">{TRACKS[c.track]?.label||c.track} · {c.cat}</span>
            <span className={"badge "+(CLASS[c.cls]||CLASS.public).c}><Icon name="lock" style={{width:12,height:12}}/> ชั้น{(CLASS[c.cls]||CLASS.public).l}</span>
            <SLAText s={c.sla} full/>
          </div>
        </div>
        <div className="vcenter" style={{gap:8}}>
          {canAssign && c.assignee && c.status!=="closed" && (() => {
            const assignStep = (c.steps||[]).find(s=>s.step_key===kAssign);
            if (assignStep?.ev_status==='done') return null;
            return (<button key="mark-assign" className="btn btn-attn" style={{background:'var(--ok-bg)',color:'var(--ok)',border:'1.5px solid var(--ok)',fontWeight:600}} onClick={()=>setConfirmAssignDone(true)}>
              <Icon name="checkCircle" style={{width:16,height:16}}/> มอบหมายผู้ดำเนินการ
            </button>);
          })()}
          {c.circular_id
            ? <span className="badge badge-ok" title="เวียนหนังสือเรื่องนี้แล้ว — ผู้ใช้ทุกคนเปิดดูได้ที่เมนูหนังสือเวียน"><Icon name="send" style={{width:12,height:12}}/> เวียนหนังสือแล้ว</span>
            : <button className="btn btn-outline" onClick={()=>setShowCirculate(true)} title="แจ้งเตือนผู้ใช้ทุกคนให้เข้ามาดูเรื่องนี้">
                <Icon name="send" style={{width:15,height:15}}/> เวียนหนังสือเรื่องนี้
              </button>}
          {role==="admin" &&
            <button className="btn btn-outline" style={{color:'var(--danger)',borderColor:'var(--danger)'}}
              onClick={()=>setShowDelete(true)}>
              <Icon name="x" style={{width:15,height:15}}/> ลบสำนวน
            </button>}
        </div>
      </div>

      <div className="grid" style={{gridTemplateColumns:"1.7fr 1fr",alignItems:"start"}}>
        <div className="card">
          <div className="tabs" style={{padding:"0 18px"}}>
            {[["memos","การเกษียน"],["info","รายละเอียด"],["tasks","งานย่อย"],["files","คลังสำนวน"],["timeline","ไทม์ไลน์ & SLA"]].map(([v,l])=>
              <button key={v} className={"tab "+(tab===v?"active":"")} onClick={()=>setTab(v)}>{l}</button>)}
          </div>
          <div className="card-pad" style={{padding:24}}>
            {tab==="memos" && <CaseMemosTab caseId={c.id} refresh={memosVersion}/>}
            {tab==="tasks" && <CaseTasksTab caseId={c.id} caseAssignee={c.assignee} officers={officers} currentUser={currentUser} role={role}/>}
            {tab==="info" && <>
              <h3 style={{fontSize:15,marginBottom:10}}>เนื้อหาเรื่อง</h3>
              <p className="muted" style={{lineHeight:1.7,fontSize:14.5}}>{c.detail}</p>
              <hr className="hr" style={{margin:"20px 0"}}/>
              <dl className="kv">
                {c.orig_doc_no && <><dt>เลขหนังสือเดิม</dt><dd className="tnum">{c.orig_doc_no}</dd></>}
                <dt>หน่วยงานเกี่ยวข้อง</dt><dd>{c.agency}</dd>
                <dt>ช่องทางรับเรื่อง</dt><dd>{c.channel}</dd>
                <dt>วันที่รับเรื่อง</dt><dd className="tnum">{thDate(c.received)}</dd>
                <dt>ครบกำหนด (SLA)</dt><dd className="tnum">{thDate(c.due)} <SLAText s={c.sla} full/></dd>
              </dl>
            </>}
            {tab==="files" && <div className="grid" style={{gap:10}}>
              <div className="notice notice-info"><Icon name="shieldCheck"/><div>ไฟล์เก็บนอก web root · ตรวจไวรัสแล้ว · ดาวน์โหลดต้องตรวจสิทธิ์ซ้ำและบันทึก Audit</div></div>
              <CaseSignRequests caseId={c.id} reloadKey={signReqKey} currentUser={currentUser}
                onSign={(r, step)=>{
                  const f = (c.files||[]).find(x => String(x.id) === String(r.current_file_id));
                  if (f) setSignFile({ ...f, _step: step.id }); else alert('ไม่พบไฟล์ฉบับล่าสุด — กรุณาโหลดหน้าใหม่');
                }}
                onChanged={async ()=>{ try { setC(await api.getCase(c.id)); } catch {} }}/>
              {orderSignedFiles(c.files).map(({f, child},i)=>{
                const base = window.__APP_BASE__ || '';
                const isPdf = f.sn ? f.sn.toLowerCase().endsWith('.pdf') || f.n.toLowerCase().endsWith('.pdf') : f.n.toLowerCase().endsWith('.pdf');
                const fileUrl = f.sn ? base + '/api/file.php?case=' + encodeURIComponent(f.sn) : null;
                const isImg = /\.(jpe?g|png|gif|webp|bmp)$/i.test(f.sn || f.n || '');
                const signed = f.kind === 'signed';
                let dg = null;   // ลายเซ็นดิจิทัล PAdES (ระยะ 3)
                if (signed && f.stamp_meta) { try { dg = JSON.parse(f.stamp_meta).digital || null; } catch {} }
                return (
                  <React.Fragment key={f.id || i}>
                  <div className="file-row" style={child ? {marginLeft:28,borderLeft:'3px solid var(--accent)'} : undefined}>
                    {isImg && fileUrl
                      ? <img src={fileUrl+'&inline=1'} alt="" loading="lazy" style={{width:40,height:40,objectFit:"cover",borderRadius:6,border:"1px solid var(--line)",cursor:"pointer"}} onClick={()=>setPdfModal({url: fileUrl+'&inline=1', filename: f.n})}/>
                      : <Icon name="file" style={{width:18,height:18,color:isPdf?"#ef4444":"var(--maroon)"}}/>}
                    <span style={{flex:1,minWidth:0,display:'flex',flexDirection:'column'}}>
                      <span style={{fontWeight:500,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.n}</span>
                      {signed && <span className="tiny muted" style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={f.sign_note ? 'ข้อสั่งการ: ' + f.sign_note : undefined}>
                        ลงนามโดย {f.signed_by_name || '-'}{f.signed_at ? ' · ' + thDate(String(f.signed_at).slice(0,10)) + ' ' + String(f.signed_at).slice(11,16) + ' น.' : ''}{f.sign_note ? ' · ' + f.sign_note : ''}</span>}
                    </span>
                    {dg && <span className="badge badge-ok" style={{fontSize:11}}
                      title={`ลายเซ็นดิจิทัล ${dg.level || 'PAdES'} · ${dg.subject_cn || ''}${dg.mode === 'org' ? ' (ตราประทับของหน่วยงาน)' : ''} · ออกโดย ${dg.issuer_cn || '-'}${dg.self_signed ? ' (ใบรับรองทดสอบ)' : ''}${dg.tsa_time ? ' · TSA ' + dg.tsa_time : ''}`}>
                      <Icon name="shieldCheck" style={{width:11,height:11}}/> ดิจิทัล</span>}
                    {signed && f.verify_code && <a href={base + '/verify.php?c=' + f.verify_code} target="_blank" rel="noopener noreferrer" className="badge badge-info"
                      style={{fontSize:11,textDecoration:'none'}} title={'เปิดหน้าตรวจสอบเอกสาร · รหัส ' + String(f.verify_code).replace(/(.{4})(?=.)/g, '$1-')}>ตรวจสอบ</a>}
                    {signed ? <span className="badge badge-ok" style={{fontSize:11}} title={f.sha256 ? 'SHA-256: ' + f.sha256 : undefined}>ฉบับลงนาม</span>
                      : (c.files||[]).some(x => x.kind === 'signed' && x.parent === f.id) && <span className="badge" style={{fontSize:11}}>ต้นฉบับ</span>}
                    <span className={"badge "+(CLASS[f.c]||CLASS.public).c} style={{fontSize:11}}>{(CLASS[f.c]||CLASS.public).l}</span>
                    <span className="fmeta">{f.s}</span>
                    {(isPdf || isImg) && fileUrl && (
                      <button className="icon-btn" style={{width:30,height:30}} title={isImg ? "ดูรูปภาพ" : "ดูไฟล์ PDF"}
                        onClick={()=>setPdfModal({url: fileUrl+'&inline=1', filename: f.n})}>
                        <Icon name="eye" style={{width:15,height:15,color:'var(--accent)'}}/>
                      </button>
                    )}
                    {fileUrl && (
                      <a href={fileUrl} download={f.n} className="icon-btn" style={{width:30,height:30,display:'flex',alignItems:'center',justifyContent:'center'}} title="ดาวน์โหลด">
                        <Icon name="download" style={{width:15,height:15}}/>
                      </a>
                    )}
                    {fileUrl && f.id && signCanSign(f) && (
                      <button className="icon-btn" style={{width:30,height:30}} title={signed ? 'ลงนามต่อจากฉบับนี้ (ทดลอง)' : 'ลงนามพร้อมข้อสั่งการ (ทดลอง)'} onClick={()=>setSignFile(f)}>
                        <Icon name="stamp" style={{width:15,height:15,color:'var(--accent)'}}/>
                      </button>
                    )}
                    {fileUrl && f.id && signCanSign(f) && (
                      <button className="icon-btn" style={{width:30,height:30}} title="ขอให้ลงนามต่อกันหลายคนตามลำดับ (ทดลอง)" onClick={()=>setSignReq(f)}>
                        <Icon name="send" style={{width:15,height:15,color:'var(--accent)'}}/>
                      </button>
                    )}
                  </div>
                  </React.Fragment>
                );
              })}
              {(!c.files||c.files.length===0) && <div className="muted sm" style={{padding:'12px 0'}}>ยังไม่มีไฟล์แนบ</div>}
            </div>}
            {pdfModal && <PdfModal url={pdfModal.url} filename={pdfModal.filename} onClose={()=>setPdfModal(null)}/>}
            {signFile && <SignFileModal file={signFile} currentUser={currentUser} prior={signPriorFromFiles(c.files, signFile)} requestStep={signFile._step || null}
              onClose={()=>setSignFile(null)}
              onDone={async ()=>{ setSignFile(null); setSignReqKey(k => k + 1); try { setC(await api.getCase(c.id)); } catch {} }}/>}
            {signReq && <SignRequestModal file={signReq} onClose={()=>setSignReq(null)}
              onDone={async ()=>{ setSignReq(null); setSignReqKey(k => k + 1); try { setC(await api.getCase(c.id)); } catch {} }}/>}
            {tab==="timeline" && (canEditSla || c.sla_override) && (c.steps||[]).length > 0 && (
              <div className="vcenter between" style={{gap:8,marginBottom:10,flexWrap:'wrap'}}>
                <span className="sm muted">{c.sla_override ? <><Icon name="clock" style={{width:13,height:13,verticalAlign:-2}}/> เรื่องนี้ใช้ SLA ที่ปรับเฉพาะเรื่อง</> : 'ใช้ SLA ตามค่าเริ่มต้นของระบบ'}</span>
                {canEditSla && <button className="btn btn-outline btn-sm" onClick={()=>setShowSla(true)}><Icon name="clock" style={{width:14,height:14}}/> ปรับ SLA เรื่องนี้</button>}
              </div>
            )}
            {tab==="timeline" && !(c.children||[]).length && <CaseTimeline
              steps={(c.steps||[]).map(s=>({...s, _case_id: c.id}))}
              onRefresh={()=>{ api.getCase(c.id).then(full=>setC(full)); }}
              canEditStep={canEditStep} role={role} people={c.position_people}/>}
            {tab==="timeline" && (c.children||[]).length > 0 && (() => {
              // มอบหลายกลุ่ม: ขั้นก่อนแยกกลุ่มแสดงร่วมกัน แล้วแยกเส้นเวลาเป็น 1 เส้นต่อกลุ่ม
              const all = c.steps || [];
              const sp  = all.find(s => s.step_key === 'propose_group' || s.step_key === 'ga_assign');
              const cut = sp ? sp.sort_order : -Infinity;
              const pre = all.filter(s => s.sort_order < cut);
              const after = (steps, cid) => (steps || []).filter(s => s.sort_order >= cut).map(s => ({...s, _case_id: cid}));
              const refresh = () => { api.getCase(c.id).then(full=>setC(full)); };
              const lanes = [
                { key: c.id, group: c.assigned_group || 'กลุ่มหลัก', main: true, cid: c.id, lawyer: c.lawyer_name, steps: after(all, c.id) },
                ...c.children.map(k => ({ key: k.id, group: k.assigned_group, cid: k.id, lawyer: k.lawyer_name, status: k.status, steps: after(k.steps, k.id) })),
              ];
              const doneOf = (st) => st.filter(s => s.ev_status === 'done').length;
              return <div>
                {pre.length > 0 && <>
                  <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>ขั้นตอนร่วม (ก่อนแยกกลุ่ม)</div>
                  <CaseTimeline steps={pre.map(s=>({...s, _case_id: c.id}))} onRefresh={refresh}
                    canEditStep={canEditStep} role={role} people={c.position_people}/>
                </>}
                <div className="vcenter" style={{gap:6,margin:'14px 0 8px',fontSize:13,fontWeight:600}}>
                  <Icon name="users" style={{width:14,height:14,color:'var(--maroon)'}}/> แยกดำเนินการ {lanes.length} กลุ่ม
                </div>
                <div style={{display:'grid',gridTemplateColumns:`repeat(${lanes.length}, minmax(280px, 1fr))`,gap:12,overflowX:'auto',paddingBottom:4}}>
                  {lanes.map(L => (
                    <div key={L.key} style={{border:'1px solid var(--line)',borderTop:`3px solid ${L.main ? 'var(--maroon)' : 'var(--info, #2f6fb0)'}`,borderRadius:10,padding:'10px 10px 4px',minWidth:0}}>
                      <div style={{marginBottom:8}}>
                        <div style={{fontWeight:700,fontSize:13.5,color:'var(--maroon)',lineHeight:1.35}}>{L.group}</div>
                        <div className="tiny muted vcenter" style={{gap:6,flexWrap:'wrap',marginTop:2}}>
                          <span className="badge" style={{fontSize:10.5}}>{L.main ? 'กลุ่มหลัก' : 'กลุ่มร่วม'}</span>
                          {L.main ? <span className="code">{L.cid}</span>
                            : <span className="code" style={{cursor:'pointer',color:'var(--maroon)'}} onClick={()=>onOpenCase && onOpenCase(L.cid)}>{L.cid}</span>}
                          <span>· {doneOf(L.steps)}/{L.steps.length} ขั้น</span>
                          {L.lawyer && <span>· {L.lawyer}</span>}
                        </div>
                      </div>
                      <CaseTimeline steps={L.steps} onRefresh={refresh}
                        canEditStep={L.main ? canEditStep : (()=>false)} role={role} people={L.main ? c.position_people : undefined}/>
                    </div>
                  ))}
                </div>
              </div>;
            })()}
          </div>
        </div>

        <div className="grid" style={{gap:16}}>
          <div className="card card-pad">
            <h3 style={{fontSize:15,marginBottom:14}}>ผู้รับผิดชอบ</h3>
            {o ? <div>
                {(c.assigned_group || o.group) && <div style={{fontSize:16,fontWeight:700,color:'var(--maroon)',marginBottom:8,lineHeight:1.3}}>{c.assigned_group || o.group}</div>}
                {(c.co_groups || []).length > 0 && <div style={{marginBottom:10}}>
                  <div className="faint tiny" style={{marginBottom:4}}>กลุ่มร่วมดำเนินการ</div>
                  <div style={{display:'flex',flexDirection:'column',gap:4}}>{c.co_groups.map(g => { const k = childOf(g); return (
                    <div key={g} className="vcenter" style={{gap:6,flexWrap:'wrap'}}>
                      <span className="badge badge-info" style={{fontSize:11.5}}>{g}</span>
                      {k && <span className="tiny muted">
                        <span className="code" style={{cursor:'pointer',color:'var(--maroon)'}} onClick={()=>onOpenCase && onOpenCase(k.id)}>{k.id}</span>
                        {' · '}{STATUS[k.status]?.label || k.status}{k.lawyer_name ? ` · ${k.lawyer_name}` : ''}{k.report_sent_at ? ' · รายงานแล้ว' : ''}</span>}
                    </div>); })}</div>
                </div>}
                <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>เจ้าหน้าที่ผู้รับผิดชอบ</div>
                <div className="vcenter" style={{gap:12}}>
                  <span className="avatar" style={{width:40,height:40}}>{o.init}</span>
                  <div>
                    <div style={{fontWeight:600}}>{o.name}</div>
                    <div className="muted sm">{o.role}</div>
                  </div>
                </div>
              </div>
              : <div className="notice notice-warn"><Icon name="alert"/><div>ยังไม่ได้แต่งตั้งผู้สอบสวน</div></div>}

            {/* หัวหน้าธุรการ: เกษียนเรื่องเสนอ ผอ.สำนัก */}
            {isHeadSec && !c.assignee && !["closed","assigned","investigating","reporting"].includes(c.status) &&
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setShowPropose(true)}>
                <Icon name="edit" style={{width:16,height:16}}/> เกษียนเรื่อง
              </button>}

            {/* เลขรับภายในกลุ่ม (หลังเกษียนถึงผู้อำนวยการกลุ่ม) */}
            {c.group_recv_no && <div style={{marginTop:14,paddingTop:14,borderTop:'1px solid var(--line)'}}>
              <div className="faint tiny" style={{marginBottom:4,textTransform:'uppercase',letterSpacing:'.04em'}}>เลขรับภายในกลุ่ม</div>
              <div className="code" style={{fontSize:15,color:'var(--maroon)',fontWeight:700}}>{c.group_recv_no}</div>
            </div>}

            {/* ผู้ดำเนินการ (เจ้าหน้าที่ส่งต่อให้) */}
            {c.lawyer_name && <div style={{marginTop:14,paddingTop:14,borderTop:'1px solid var(--line)'}}>
              <div className="faint tiny" style={{marginBottom:8,textTransform:'uppercase',letterSpacing:'.04em'}}>{workerTitle}ผู้ดำเนินการ</div>
              <div className="vcenter" style={{gap:12}}>
                <span className="avatar" style={{width:40,height:40}}>{c.lawyer_init}</span>
                <div>
                  <div style={{fontWeight:600}}>{c.lawyer_name}</div>
                  {c.lawyer_role && <div className="muted sm">{c.lawyer_role}</div>}
                </div>
              </div>
            </div>}

            {/* ผอ.สำนัก อนุมัติ/แก้ไข ข้อเสนอมอบหมาย (แทนการเกษียน) */}
            {(role==="dir_admin" || role==="admin") && caseProposal && c.status!=="closed" &&
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setApproveOpen(true)}><Icon name="gavel" style={{width:16,height:16}}/> มอบหมายสั่งการ</button>}

            {/* เจ้าหน้าที่ผู้รับผิดชอบ (clerk) เกษียนเรื่องถึงผู้อำนวยการกลุ่ม — สายนิติการเท่านั้น */}
            {!isGeneral && o && c.status!=="closed" && viewerIsClerk && !c.group_recv_no &&
              <button className="btn btn-outline btn-block" style={{marginTop:14}} onClick={()=>setForwardGroup(true)}><Icon name="flag" style={{width:16,height:16}}/> เกษียนเรื่อง</button>}

            {/* สายบริหารทั่วไป: เจ้าหน้าที่ธุรการ (ผู้รับผิดชอบ) บันทึกร่างรายงาน (แก้ได้) แล้วส่งให้ ผอ.สำนัก */}
            {isGeneral && viewerIsClerk && c.status!=="closed" && !c.report_sent_at && <>
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setGenReportOpen(true)}><Icon name="checkCircle" style={{width:16,height:16}}/> {(c.report_note || c.status==='reporting') ? 'แก้ไขรายงานการดำเนินงาน' : 'รายงานการดำเนินงาน'}</button>
              {(c.report_note || c.status==='reporting') &&
                <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--ok)',color:'var(--ok)'}} onClick={()=>setGenSendOpen(true)}><Icon name="send" style={{width:16,height:16}}/> ส่งรายงานไปยังผู้อำนวยการสำนักนิติการ</button>}
            </>}
            {isGeneral && viewerIsClerk && c.report_sent_at &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>ส่งรายงานการดำเนินงานให้ ผอ.สำนักแล้ว</div></div>}

            {/* สายนิติการ: หัวหน้ากลุ่ม (ผอ.กลุ่ม) มอบหมายนิติกรในกลุ่ม */}
            {!isGeneral && isGroupLead && c.status!=="closed" && (c.group_recv_no || c.assigned_group) && !c.lawyer_sent_at &&
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setAssignLawyer(true)}><Icon name="gavel" style={{width:16,height:16}}/> {c.lawyer_name ? ("เปลี่ยน"+workerTitle+"ผู้ดำเนินการ") : ("มอบหมาย"+workerTitle)}</button>}

            {/* ส่งเรื่องไปให้ผู้ดำเนินการ (ล็อกการเปลี่ยนหลังกดยืนยัน) — สายนิติการ */}
            {!isGeneral && isGroupLead && c.status!=="closed" && c.lawyer_name && !c.lawyer_sent_at &&
              <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--ok)',color:'var(--ok)'}} onClick={()=>setSendLawyer(true)}><Icon name="send" style={{width:16,height:16}}/> ส่งเรื่องไปให้{workerTitle}</button>}

            {/* หัวหน้ากลุ่ม: ผู้ดำเนินการส่งรายงานกลับมาแล้ว → ดูรายงาน — สายนิติการ */}
            {!isGeneral && c.has_report && isGroupLead &&
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setViewReportOpen(true)}><Icon name="checkCircle" style={{width:16,height:16}}/> {workerTitle}ส่งรายงานกลับมาแล้ว — คลิกเพื่อดูรายงาน</button>}

            {/* แสดงสถานะเมื่อส่งเรื่องให้ผู้ดำเนินการแล้ว แต่ยังไม่ได้รับรายงานกลับ — สายนิติการ */}
            {!isGeneral && c.lawyer_sent_at && !c.has_report &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>ส่งเรื่องให้{workerTitle}ผู้ดำเนินการแล้ว — ล็อกการเปลี่ยน{workerTitle}</div></div>}

            {/* ผู้ดำเนินการ (นิติกร): ผอ.กลุ่มส่งรายงานกลับให้แก้ไข */}
            {viewerIsLawyer && c.revise_note && !c.report_sent_at &&
              <div className="notice notice-warn" style={{marginTop:14}}><Icon name="flag"/><div>
                <b>{c.revise_note.title === 'ผอ.สำนักส่งกลับให้นิติกรแก้ไข' ? 'ผอ.สำนักส่งรายงานกลับให้แก้ไข'
                   : c.revise_note.title === 'ถูกตีกลับให้แก้ไข — ส่งนิติกรแก้ไข' ? 'เรื่องถูกตีกลับให้แก้ไข'
                   : leadTitle + 'ส่งรายงานกลับให้แก้ไข'}</b>{c.revise_note.by ? ` (${c.revise_note.by})` : ''}
                <div className="tiny muted" style={{marginTop:2}}>แก้ไขแล้วส่งรายงาน — รายงานจะเสนอตามขั้นตอนเดิม ({leadTitle} → ผอ.สำนัก)</div>
                <div className="sm" style={{whiteSpace:'pre-wrap',marginTop:4}}>{c.revise_note.text}</div>
              </div></div>}

            {/* ผู้ดำเนินการ (นิติกร): รายงานผล (ร่าง แก้ได้) / ส่งรายงาน / เกษียนกลับ */}
            {viewerIsLawyer && c.status!=="closed" && !c.report_sent_at && <>
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setReportOpen(true)}><Icon name="checkCircle" style={{width:16,height:16}}/> {(c.report_note || c.status==='reporting') ? 'แก้ไขรายงานผล' : 'รายงานผลการดำเนินการ'}</button>
              {(c.report_note || c.status==='reporting') &&
                <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--ok)',color:'var(--ok)'}} onClick={()=>setSendReportOpen(true)}><Icon name="send" style={{width:16,height:16}}/> ส่งรายงานให้ {leadTitle}</button>}
              <button className="btn btn-outline btn-block" style={{marginTop:10}} onClick={()=>setReturnOpen(true)}><Icon name="flag" style={{width:16,height:16}}/> เกษียนกลับให้ {leadTitle}</button>
            </>}
            {viewerIsLawyer && c.report_sent_at &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>ส่งรายงานผลให้ {leadTitle}แล้ว</div></div>}

            {/* สายนิติการ: ผอ.กลุ่ม ส่งรายงานผลกลับให้ธุรการ เพื่อเกษียนต่อ ผอ.สำนัก */}
            {!isGeneral && isGroupLead && c.status!=="closed" && c.has_report && !investigateDone && <>
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setForwardUpOpen(true)}><Icon name="send" style={{width:16,height:16}}/> รายงานผู้อำนวยการสำนักนิติการ</button>
              {c.report_sent_at && <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--sla-a)',color:'var(--sla-a)'}} onClick={()=>setReviseOpen(true)}><Icon name="flag" style={{width:16,height:16}}/> ส่งกลับให้{workerTitle}แก้ไขรายงาน</button>}
            </>}

            {/* ผอ.สำนักส่งกลับให้ ผอ.กลุ่มแก้ไข — ยังไม่ได้เสนอรายงานใหม่ */}
            {c.boss_return_note && c.status!=="closed" && (isGroupLead || viewerIsClerk || role==="dir_admin") &&
              <div className="notice notice-warn" style={{marginTop:14}}><Icon name="flag"/><div>
                <b>ผอ.สำนักส่งกลับให้แก้ไข</b>{c.boss_return_note.at ? ` · ${c.boss_return_note.at}` : ''}
                <div style={{whiteSpace:'pre-wrap',marginTop:4}}>{c.boss_return_note.text}</div>
                {isGroupLead && <div className="tiny muted" style={{marginTop:6}}>ทบทวนรายงาน — ส่งกลับให้นิติกรแก้ไข หรือเสนอรายงานถึง ผอ.สำนักอีกครั้ง</div>}
              </div></div>}
            {/* ผอ.กลุ่ม: ส่งกลับให้แก้ไขแล้ว รอรายงานใหม่ */}
            {!isGeneral && isGroupLead && c.revise_note && !c.report_sent_at &&
              <div className="notice notice-warn" style={{marginTop:14}}><Icon name="flag"/><div>ส่งรายงานกลับให้ {c.lawyer_name || workerTitle} แก้ไขแล้ว — รอรายงานฉบับแก้ไข</div></div>}

            {/* ธุรการ: เกษียนรายงานผลต่อ ผอ.สำนัก (เฉพาะสายนิติการ — หลัง ผอ.กลุ่มส่งกลับ) */}
            {!isGeneral && viewerIsClerk && c.status!=="closed" && investigateDone && !proposeBossStarted &&
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setClerkForwardOpen(true)}><Icon name="send" style={{width:16,height:16}}/> เกษียนรายงานถึง ผอ.สำนัก</button>}

            {/* ธุรการ: เสนอรายงานต่อ ผอ.สำนัก เรียบร้อยแล้ว */}
            {!isGeneral && viewerIsClerk && investigateDone && proposeBossStarted &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>ได้เสนอรายงานต่อผู้อำนวยการสำนักเรียบร้อยแล้ว</div></div>}

            {/* ผอ.สำนัก: ได้รับรายงานผลคืนจากธุรการ → ดูรายงาน (เริ่มขั้นออกคำสั่งอัตโนมัติ) + สั่งการ */}
            {(role==="dir_admin" || role==="admin") && proposeBossStarted && c.status!=="closed" && !c.ext_sent_at && <>
              <button className="btn btn-primary btn-block" style={{marginTop:14}}
                onClick={()=>{ setViewReportOpen(true); ensureOrderStarted(); }}>
                <Icon name="eye" style={{width:16,height:16}}/> ดูรายงานผลการดำเนินงาน
              </button>
              <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--maroon)',color:'var(--maroon)'}}
                onClick={()=>setBossMode('external')}>
                <Icon name="send" style={{width:16,height:16}}/> ส่งรายงานให้หน่วยงานภายนอก
              </button>
              <button className="btn btn-outline btn-block" style={{marginTop:10}}
                onClick={()=>setBossMode('return')} disabled={!c.lawyer}
                title={c.lawyer ? '' : 'เรื่องนี้ยังไม่มีนิติกรผู้ดำเนินการ'}>
                <Icon name="flag" style={{width:16,height:16}}/> ส่งกลับให้นิติกรแก้ไข
              </button>
            </>}

            {/* ส่งรายงานให้หน่วยงานภายนอก: สถานะ + หัวหน้าธุรการ (ส่งเอกสารออก / บันทึกการลงนาม / ถูกตีกลับ) */}
            {c.ext_sent_at && c.status!=="closed" && <>
              <div className="notice notice-info" style={{marginTop:14}}><Icon name="send"/><div>
                <b>ผอ.สำนักสั่งส่งรายงานให้หน่วยงานภายนอก</b>{c.ext_agency ? <> — {c.ext_agency}</> : ''}
                <div className="sm" style={{marginTop:4}}>{c.ext_dispatched_at ? 'หัวหน้าธุรการส่งเอกสารออกแล้ว — รอเลขาธิการ กอศ. หรือผู้ทำหน้าที่แทนลงนาม' : 'รอหัวหน้าธุรการนำเอกสารส่งออกจากสำนัก'}</div>
                {c.ext_note?.text && <div className="sm muted" style={{whiteSpace:'pre-wrap',marginTop:4}}>{c.ext_note.text}</div>}
              </div></div>
              {(role==="head_secretary" || role==="admin") && <>
                {!c.ext_dispatched_at && <button className="btn btn-primary btn-block" style={{marginTop:10}} onClick={()=>setExtAct('dispatch')}>
                  <Icon name="send" style={{width:16,height:16}}/> บันทึกส่งเอกสารออกจากสำนัก</button>}
                <button className={"btn btn-block " + (c.ext_dispatched_at ? "btn-primary" : "btn-outline")} style={{marginTop:10}} onClick={()=>setExtAct('sign')}>
                  <Icon name="checkCircle" style={{width:16,height:16}}/> บันทึกการลงนาม — เสร็จสิ้น</button>
                <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--sla-a)',color:'var(--sla-a)'}} onClick={()=>setExtAct('return')}>
                  <Icon name="flag" style={{width:16,height:16}}/> ถูกตีกลับให้แก้ไข — ส่งนิติกร</button>
              </>}
            </>}
            {c.sign_name && c.status==="closed" &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>
                <b>ลงนามแล้ว — เสร็จสิ้น</b>
                <div className="sm" style={{marginTop:4}}>{c.sign_name} · {c.sign_position}{c.sign_date ? ` · ${thDate(String(c.sign_date).slice(0,10))}` : ''}{c.ext_agency ? ` · ส่งถึง ${c.ext_agency}` : ''}</div>
              </div></div>}

            {/* หัวหน้าธุรการ: หลังออกคำสั่งเสร็จ → เก็บเรื่อง / ดำเนินการเป็นเรื่องใหม่ */}
            {role==="head_secretary" && c.status==="closed" && orderDone && !c.has_archive && <>
              <button className="btn btn-primary btn-block" style={{marginTop:14}} onClick={()=>setHsArchiveOpen(true)}>
                <Icon name="checkCircle" style={{width:16,height:16}}/> เก็บเรื่อง — เสร็จสิ้นการดำเนินงาน
              </button>
              {!isGeneral && <button className="btn btn-outline btn-block" style={{marginTop:10}} onClick={()=>setHsReopenOpen(true)}>
                <Icon name="flag" style={{width:16,height:16}}/> ดำเนินการเป็นเรื่องใหม่
              </button>}
              <button className="btn btn-outline btn-block" style={{marginTop:10,borderColor:'var(--maroon)',color:'var(--maroon)'}} onClick={()=>setSendLetterOpen(true)}>
                <Icon name="send" style={{width:16,height:16}}/> จัดทำหนังสือส่ง
              </button>
            </>}
            {role==="head_secretary" && c.has_archive &&
              <div className="notice notice-ok" style={{marginTop:14}}><Icon name="checkCircle"/><div>เรื่องนี้ถูกจัดเก็บแล้ว</div></div>}
          </div>

          <div className="card card-pad">
            <h3 style={{fontSize:15,marginBottom:12}}>ความคืบหน้า</h3>
            <div className="between" style={{marginBottom:8}}><span className="muted sm">{STATUS[c.status].label}</span><span style={{fontWeight:700,fontSize:18}} className="tnum">{slaProgress}%</span></div>
            <div className="progress"><i style={{width:slaProgress+"%"}}></i></div>
            <div className="faint tiny" style={{marginTop:6}}>ดำเนินการแล้ว {_doneSteps} จาก {_totalSteps} ขั้นตอน</div>
            <div className="muted tiny" style={{marginTop:10}}>ครบกำหนด {thDate(c.due)}</div>
          </div>

          <div className="card card-pad">
            <h3 style={{fontSize:15,marginBottom:12}}>ผู้ร้อง</h3>
            <dl className="kv" style={{gridTemplateColumns:"90px 1fr"}}>
              <dt>ชื่อ</dt><dd>{c.anon? <span className="badge badge-warn"><span className="dot"></span>ไม่ประสงค์ออกนาม</span> : c.complainant}</dd>
              <dt>ติดต่อ</dt><dd className="sm">{c.contact}</dd>
            </dl>
            {c.anon && <div className="notice notice-warn tiny" style={{marginTop:12,padding:"10px 12px"}}><Icon name="lock" style={{width:15,height:15}}/><div>ข้อมูลติดต่อถูกปกปิดจากผู้ถูกร้อง เปิดเผยเฉพาะผู้รับผิดชอบ</div></div>}
          </div>
        </div>
      </div>

      {showAssignDone && (() => {
        const assignStep = (c.steps||[]).find(s=>s.step_key===kAssign);
        const fakeStep = { label:'มอบหมายผู้ดำเนินการ', step_key:kAssign, event_id: assignStep?.event_id, _case_id: c.id };
        const handleConfirm = async ({ note, file }) => {
          let eid = assignStep?.event_id;
          if (!eid) {
            const created = await api.createEvent({ case_id:c.id, step_key:kAssign, ev_status:'active' });
            eid = created.id;
          }
          let attachFields = {};
          if (file) {
            const uploaded = await api.uploadEventFile(eid, file);
            attachFields = { attachment_name:uploaded.attachment_name, attachment_path:uploaded.attachment_path, attachment_size:uploaded.attachment_size, _has_file:true };
          }
          await api.updateEvent(eid, { ev_status:'done', detail:note||null, ...attachFields });
          const fresh = await api.getCase(c.id);
          setC(fresh); bumpMemos();
          setShowAssignDone(false);
        };
        return <StepDoneModal step={fakeStep} onConfirm={handleConfirm} onClose={()=>setShowAssignDone(false)}/>;
      })()}
      {confirmAssignDone && <ConfirmAssignDoneModal c={c} officer={o} close={()=>setConfirmAssignDone(false)} onConfirm={async (note)=>{
        const assignStep = (c.steps||[]).find(s=>s.step_key===kAssign);
        let eid = assignStep?.event_id;
        if (!eid) {
          const created = await api.createEvent({ case_id:c.id, step_key:kAssign, ev_status:'active' });
          eid = created.id;
        }
        await api.updateEvent(eid, { ev_status:'done', detail: note ? note.trim() : null });
        // sync ข้อสั่งการกลับไปที่ข้อเสนอ (review_note) เพื่อให้รายการเกษียนตรงกัน
        if (note && note.trim()) { try { await api.updateProposalNote(c.id, note.trim()); } catch(e){} }
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        setConfirmAssignDone(false);
        if (onRefresh) onRefresh();
      }}/>}
      {approveOpen && caseProposal && <ApproveProposalModal proposal={caseProposal} officers={officers}
        onClose={()=>setApproveOpen(false)}
        onApproved={async ()=>{ setApproveOpen(false); const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
          api.getAssignProposals(cid).then(rows => setCaseProposal((rows && rows[0]) || null)).catch(()=>{});
          if (onRefresh) onRefresh(); }}/>}
      {showPropose && <ProposeModal case_={c} officers={officers}
        onClose={()=>setShowPropose(false)}
        onSaved={async ()=>{ setShowPropose(false); if (onRefresh) await onRefresh(); const fresh = await api.getCase(c.id); setC(fresh); back(); }}/>}
      {assign && <AssignModal c={c} officers={officers} close={()=>setAssign(false)} onAssign={async (oid)=>{
        await updateCase(c.id, {assignee:oid, status:["screening","received","case"].includes(c.status)?"assigned":c.status});
        api.getCase(c.id).then(full => setC(full));
        setAssign(false);
      }}/>}
      {assignLawyer && <AssignLawyerModal c={c} officers={officers} close={()=>setAssignLawyer(false)} onAssign={async (oid, note)=>{
        await updateCase(c.id, {lawyer_id:oid, lawyer_note:note});
        api.getCase(c.id).then(full => { setC(full); bumpMemos(); });
        setAssignLawyer(false);
      }}/>}
      {sendLawyer && <SendToLawyerModal c={c} close={()=>setSendLawyer(false)} onConfirm={async ()=>{
        await updateCase(c.id, {lawyer_send:true});
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        setSendLawyer(false);
        if (onRefresh) onRefresh();
      }}/>}
      {forwardGroup && <ForwardToGroupModal c={c} close={()=>setForwardGroup(false)} onDone={async ()=>{
        setForwardGroup(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {reportOpen && <ReportResultModal c={c} close={()=>setReportOpen(false)} onDone={async ()=>{
        setReportOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {genReportOpen && <ReportResultModal c={c}
        action="clerk_report" title="รายงานการดำเนินงาน" submitLabel="บันทึกรายงาน"
        prefillOverride={"เรียน ผู้อำนวยการสำนักนิติการ\n"}
        infoText="บันทึกร่างรายงานการดำเนินงานตามข้อสั่งการ (แนบไฟล์ PDF/รูปภาพได้หลายไฟล์ — ไม่บังคับ) — แก้ไขได้จนกว่าจะกด “ส่งรายงานไปยังผู้อำนวยการสำนักนิติการ”"
        close={()=>setGenReportOpen(false)} onDone={async ()=>{
        setGenReportOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {genSendOpen && <SendReportModal c={c}
        action="clerk_report_send" title="ยืนยันส่งรายงานไปยังผู้อำนวยการสำนักนิติการ" recipient="ผอ.สำนัก"
        close={()=>setGenSendOpen(false)} onDone={async ()=>{
        setGenSendOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {sendReportOpen && <SendReportModal c={c} close={()=>setSendReportOpen(false)} onDone={async ()=>{
        setSendReportOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {returnOpen && <ReturnToDirModal c={c} close={()=>setReturnOpen(false)} onDone={async ()=>{
        setReturnOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {forwardUpOpen && <ForwardUpModal c={c} noteLabel="ความเห็น/ข้อสั่งการ" requireExtra
        {...(isGeneral ? { info:'หัวหน้าธุรการเสนอรายงานผลตรงถึง ผอ.สำนัก (เริ่มขั้นเสนอผู้บังคับบัญชา)' }
          : (!c.assignee || viewerIsClerk) ? { info:'เสนอรายงานผลจากนิติกรถึง ผอ.สำนัก โดยตรง (เรื่องที่ ผอ.สำนักส่งตรงถึงกลุ่ม — เริ่มขั้นเสนอผู้บังคับบัญชา)' } : {})}
        close={()=>setForwardUpOpen(false)} onDone={async ()=>{
        setForwardUpOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {viewReportOpen && (() => {
        // ผอ.กลุ่ม พิจารณารายงาน: รายงาน ผอ.สำนัก หรือส่งกลับให้นิติกรแก้ไข (ทั้งสองทางต้องมีข้อสั่งการ)
        const canForward = !isGeneral && isGroupLead && c.status!=="closed" && c.has_report && !investigateDone;
        return <ViewReportModal c={c} close={()=>setViewReportOpen(false)}
          onForward={canForward ? ()=>{ setViewReportOpen(false); setForwardUpOpen(true); } : null}
          onRevise={canForward && c.report_sent_at ? ()=>{ setViewReportOpen(false); setReviseOpen(true); } : null}/>;
      })()}
      {reviseOpen && <ReviseReportModal c={c} officers={officers} close={()=>setReviseOpen(false)} onDone={async ()=>{
        setReviseOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {extAct === 'dispatch' && <ForwardUpModal c={c} close={()=>setExtAct(null)}
        action="hs_dispatch" title="บันทึกส่งเอกสารออกจากสำนัก"
        info={'นำเอกสารส่งออกจากสำนักถึง ' + (c.ext_agency || 'หน่วยงานภายนอก') + ' เพื่อรอเลขาธิการ กอศ. หรือผู้ทำหน้าที่แทนลงนาม'}
        noteLabel="หมายเหตุ (เช่น เลขที่หนังสือส่ง)" prefill={'ส่งเอกสารออกจากสำนักแล้ว'}
        onDone={async ()=>{ setExtAct(null); const fresh = await api.getCase(c.id); setC(fresh); bumpMemos(); if (onRefresh) onRefresh(); }}/>}
      {extAct === 'sign' && <SignRecordModal c={c} close={()=>setExtAct(null)}
        onDone={async ()=>{ setExtAct(null); const fresh = await api.getCase(c.id); setC(fresh); bumpMemos(); if (onRefresh) onRefresh(); }}/>}
      {extAct === 'return' && <ReviseReportModal c={c} officers={officers} close={()=>setExtAct(null)}
        action="hs_returned" title="ถูกตีกลับให้แก้ไข — ส่งนิติกร" intro="เรื่องถูกตีกลับให้แก้ไข ส่งให้นิติกรแก้ไขโดยตรง"
        onDone={async ()=>{ setExtAct(null); const fresh = await api.getCase(c.id); setC(fresh); bumpMemos(); if (onRefresh) onRefresh(); }}/>}
      {bossMode && <BossDecisionModal c={c} mode={bossMode} close={()=>setBossMode(null)} onDone={async ()=>{
        setBossMode(null);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {orderFormOpen && (() => {
        const orderStep = (c.steps||[]).find(s=>s.step_key===kOrder);
        const fakeStep = { label: isGeneral?'สั่งการ':'ออกคำสั่ง', step_key:kOrder, event_id: orderStep?.event_id, order_items: orderStep?.order_items, _case_id: c.id };
        const handleConfirm = async ({ note, file, orderItems }) => {
          let eid = orderStep?.event_id;
          if (!eid) {
            const created = await api.createEvent({ case_id:c.id, step_key:kOrder, ev_status:'active' });
            eid = created.id;
          }
          let attachFields = {};
          if (file) {
            const uploaded = await api.uploadEventFile(eid, file);
            attachFields = { attachment_name:uploaded.attachment_name, attachment_path:uploaded.attachment_path, attachment_size:uploaded.attachment_size, _has_file:true };
          }
          await api.updateEvent(eid, { ev_status:'done', detail:note||null,
            ...(orderItems !== undefined ? { order_items: orderItems } : {}), ...attachFields });
          const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
          setOrderFormOpen(false);
          if (onRefresh) onRefresh();
        };
        return <StepDoneModal step={fakeStep} onConfirm={handleConfirm} onClose={()=>setOrderFormOpen(false)}/>;
      })()}
      {hsArchiveOpen && <ForwardUpModal c={c} close={()=>setHsArchiveOpen(false)}
        action="hs_archive" title="เก็บเรื่อง — เสร็จสิ้นการดำเนินงาน"
        info="ยืนยันเก็บเรื่องนี้เป็นเสร็จสิ้นการดำเนินงาน" noteLabel="หมายเหตุ"
        prefill={'เก็บเรื่อง เสร็จสิ้นการดำเนินงาน'}
        onDone={async ()=>{
          setHsArchiveOpen(false);
          const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
          if (onRefresh) onRefresh();
        }}/>}
      {sendLetterOpen && <SendLetterModal c={c} close={()=>setSendLetterOpen(false)} onDone={async ()=>{
        setSendLetterOpen(false);
        const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
        if (onRefresh) onRefresh();
      }}/>}
      {hsReopenOpen && <ForwardUpModal c={c} close={()=>setHsReopenOpen(false)}
        action="hs_reopen" title="ดำเนินการเป็นเรื่องใหม่"
        info="นำเรื่องกลับมาดำเนินการใหม่ — สถานะจะกลับเป็นรับเรื่องเพื่อเริ่มกระบวนการอีกครั้ง" noteLabel="หมายเหตุ"
        prefill={'นำกลับมาดำเนินการเป็นเรื่องใหม่'}
        onDone={async ()=>{
          setHsReopenOpen(false);
          const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
          if (onRefresh) onRefresh();
        }}/>}
      {clerkForwardOpen && <ForwardUpModal c={c} close={()=>setClerkForwardOpen(false)}
        action="clerk_forward" title="เกษียนรายงานถึง ผอ.สำนัก"
        info="เกษียนรายงานผลจากกลุ่มต่อ ผอ.สำนัก (เริ่มขั้นเสนอผู้บังคับบัญชา)"
        prefill={'เรียน ผู้อำนวยการสำนักนิติการ\n'}
        onDone={async ()=>{
          setClerkForwardOpen(false);
          const fresh = await api.getCase(c.id); setC(fresh); bumpMemos();
          if (onRefresh) onRefresh();
        }}/>}
      {showSla && <CaseSlaModal c={c} cap={role === 'head_secretary'} onClose={()=>setShowSla(false)} onSaved={full => full && full.id && setC(full)}/>}
      {showCirculate && <CirculateCaseModal c={c} onClose={()=>setShowCirculate(false)}
        onDone={(res)=>{ setShowCirculate(false); setC(x=>({...x, circular_id:res.id})); }}/>}
      {showDelete && <DeleteCaseModal c={c} onClose={()=>setShowDelete(false)} onDeleted={(id)=>{
        setShowDelete(false);
        if (onCaseDeleted) onCaseDeleted(id);
        back();
      }}/>}
    </div>
  );
}

/* ---------------- ช่องเลือกบุคลากรแบบค้นหา (autocomplete) — แสดงเฉพาะคนที่เลือก ----------------
   items: [{ id, name, init?, sub?, badge?, load? }] · value: id ที่เลือก · onChange(id|'') */
function OfficerPicker({ items, value, onChange, placeholder = "พิมพ์ชื่อ ตำแหน่ง หรือกลุ่มงานเพื่อค้นหา…", autoFocus }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const picked = (items || []).find(i => String(i.id) === String(value));
  const kw = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = (items || []).filter(i => {
    const t = [i.name, i.sub, i.badge].filter(Boolean).join(" ").toLowerCase();
    return kw.every(k => t.includes(k));
  });
  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => {
    const el = listRef.current && listRef.current.children[hi];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [hi]);
  const choose = (i) => { onChange(i.id); setQ(""); setOpen(false); };
  const change = () => { onChange(""); setOpen(true); setTimeout(() => inputRef.current && inputRef.current.focus(), 0); };
  const avatar = (i) => <span className="avatar" style={{flexShrink:0}}>{i.init || (i.name || "?").replace(/^(นาย|นางสาว|นาง|ว่าที่\s*ร\.ต\.\s*)/, "")[0]}</span>;

  if (picked) return (
    <div className="choice active" style={{cursor:"default"}}>
      {avatar(picked)}
      <div style={{flex:1,minWidth:0}}>
        <div className="between" style={{gap:8}}>
          <div className="ct">{picked.name}</div>
          {picked.load !== undefined && <span className="badge" style={{flexShrink:0}}>{picked.load || 0} เรื่องในมือ</span>}
        </div>
        <div className="cd">{[picked.sub, picked.badge].filter(Boolean).join(" · ") || "—"}</div>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" style={{flexShrink:0}} onClick={change}>เปลี่ยน</button>
    </div>
  );

  return (
    <div>
      <div style={{position:"relative"}}>
        <Icon name="search" style={{width:16,height:16,position:"absolute",left:12,top:12,color:"var(--ink-3)"}}/>
        <input ref={inputRef} className="input" style={{paddingLeft:36}} value={q} placeholder={placeholder} autoFocus={autoFocus}
          onChange={e => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={e => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); if (open && list[hi]) choose(list[hi]); }
            else if (e.key === "Escape") { setOpen(false); }
          }}/>
      </div>
      {open && (
        <div ref={listRef} style={{marginTop:6,maxHeight:240,overflowY:"auto",border:"1px solid var(--line)",borderRadius:10,background:"var(--surface)",boxShadow:"var(--shadow-sm)"}}>
          {list.length === 0 && <div className="faint sm" style={{padding:"12px 14px"}}>ไม่พบรายชื่อที่ตรงกับ "{q}"</div>}
          {list.map((i, idx) => (
            <div key={i.id} onMouseDown={e => { e.preventDefault(); choose(i); }} onMouseEnter={() => setHi(idx)}
              className="vcenter" style={{gap:10,padding:"8px 12px",cursor:"pointer",borderBottom:"1px solid var(--line)",background: idx === hi ? "var(--maroon-50)" : "transparent"}}>
              {avatar(i)}
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:600,fontSize:13.5}}>{i.name}</div>
                <div className="faint tiny" style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{[i.sub, i.badge].filter(Boolean).join(" · ") || "—"}</div>
              </div>
              {i.load !== undefined && <span className="badge" style={{fontSize:11,flexShrink:0}}>{i.load || 0} เรื่อง</span>}
            </div>
          ))}
        </div>
      )}
      {!open && <div className="faint tiny" style={{marginTop:6}}>ทั้งหมด {(items || []).length} คน — คลิกช่องค้นหาเพื่อดูรายชื่อ</div>}
    </div>
  );
}

/* ---------------- Modal มอบหมายนิติกร (clerk ส่งต่อให้นิติกรในกลุ่ม) ---------------- */
function AssignLawyerModal({ c, officers, close, onAssign }) {
  const wt = c.work_track === 'general' ? 'เจ้าหน้าที่ธุรการ' : 'นิติกร';
  const grp = c.assigned_group || null;
  // นิติกรในกลุ่มที่ได้รับมอบหมาย; ถ้าไม่มีใครในกลุ่ม fallback แสดงทั้งหมด
  const inGroup  = grp ? (officers||[]).filter(o => o.group === grp) : [];
  const pool     = inGroup.length ? inGroup : (officers||[]);
  const fallback = inGroup.length === 0;
  const [sel, setSel] = useState(c.lawyer || '');
  const [note, setNote] = useState(c.lawyer_note || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const noteOk = note.trim().length >= 3;

  const submit = async () => {
    const miss = [];
    if (!sel)    miss.push('เลือก' + wt + 'ผู้ดำเนินการ');
    if (!noteOk) miss.push('ระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร');
    if (miss.length) { setErr('ยังกรอกไม่ครบ — ' + miss.join(' · ')); return; }
    setSaving(true); setErr('');
    try { await onAssign(sel, note.trim()); }
    finally { setSaving(false); }
  };

  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="gavel" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>มอบหมาย{wt}ผู้ดำเนินการ</h3></div>
          <div className="vcenter" style={{gap:6}}>
            <AiAssistButton id="assign_lawyer" title={'มอบหมาย' + wt + 'ผู้ดำเนินการ'} label="AI ช่วยพิจารณา"
              fields={[
                { key:'officer', label: wt + 'ผู้ดำเนินการ', hint:'พิจารณาภาระงาน (เรื่องในมือ) และหน้าที่',
                  options: pool.map(o => ({ value: String(o.id), label: `${o.name} — ${o.load || 0} เรื่องในมือ${o.duty ? ', ' + o.duty : ''}` })) },
                { key:'note', label:'ข้อสั่งการ', hint:'ภาษาราชการ กระชับ ระบุสิ่งที่ต้องดำเนินการและกำหนดเวลา' },
              ]}
              values={{ officer: sel ? String(sel) : '', note }}
              context={[`เรื่อง ${c.id}: ${c.subject || ''}`, c.cat && `ประเภท: ${c.cat}`, c.priority && `ความเร่งด่วน: ${c.priority}`, grp && `กลุ่มที่ได้รับมอบหมาย: ${grp}`,
                c.detail && `รายละเอียด: ${String(c.detail).slice(0, 3000)}`].filter(Boolean).join('\n')}
              apply={p => { if (p.officer !== undefined) { const o = pool.find(x => String(x.id) === String(p.officer)); if (o) setSel(o.id); } if (p.note !== undefined) setNote(p.note); }}/>
            <button className="icon-btn" onClick={close}><Icon name="x"/></button>
          </div>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:16}}><Icon name="info"/><div>
            {grp
              ? (fallback ? <>กลุ่มที่ได้รับมอบหมาย <b>{grp}</b> — ไม่พบ{wt}ในกลุ่ม จึงแสดงทั้งหมด</> : <>เลือก{wt}ในกลุ่ม <b>{grp}</b> เพื่อส่งเรื่องต่อให้ดำเนินการ</>)
              : <>ยังไม่ได้ระบุกลุ่มที่ได้รับมอบหมาย — แสดง{wt}ทั้งหมด</>}
          </div></div>
          {pool.length === 0
            ? <div className="faint sm" style={{padding:'16px 0',textAlign:'center'}}>ไม่พบรายชื่อ{wt}</div>
            : <>
                <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>{wt}ผู้ดำเนินการ <span style={{color:'var(--danger)'}}>*</span></label>
                <OfficerPicker value={sel} onChange={setSel} placeholder={"พิมพ์ชื่อ" + wt + "เพื่อค้นหา…"}
                  items={pool.map(o => ({ id: o.id, name: o.name, init: o.init, sub: o.duty || o.role, badge: fallback ? (o.group || o.group_name) : undefined, load: o.load || 0 }))}/>
              </>}

          {/* ข้อสั่งการจาก ผอ.กลุ่ม (บังคับอย่างน้อย 3 ตัวอักษร) */}
          <div style={{marginTop:16}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ข้อสั่งการ <span style={{color:'var(--danger)'}}>*</span></label>
            <textarea className="input" rows={4} value={note} onChange={e=>setNote(e.target.value)}
              placeholder={"ระบุข้อสั่งการถึง" + wt + "ผู้ดำเนินการ (อย่างน้อย 3 ตัวอักษร)"}
              style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
            {!noteOk && note.length > 0 && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>ข้อสั่งการต้องมีอย่างน้อย 3 ตัวอักษร</div>}
          </div>
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={saving} onClick={submit}><Icon name="check" style={{width:16,height:16}}/> {saving?'กำลังบันทึก…':'ยืนยันมอบหมาย'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- ผอ.กลุ่ม ส่งรายงานกลับให้แก้ไข — ค่าเริ่มต้นนิติกรคนเดิม เลือกคนอื่นดำเนินการต่อได้ ---------------- */
/* ---------------- ช่องแนบไฟล์หลายไฟล์ (อัปโหลดเข้าคลังสำนวนตอนกดส่ง) ---------------- */
const ATTACH_EXT = ['pdf','jpg','jpeg','png','gif','webp','bmp','zip','docx','xlsx'];
function AttachFilesField({ files, setFiles, disabled, onError, label = 'ไฟล์แนบ', hint }) {
  const addFiles = (list) => {
    const max = maxUploadBytes(); const bad = [];
    const add = Array.from(list || []).filter(f => {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!ATTACH_EXT.includes(ext)) { bad.push(f.name + ' (ประเภทไฟล์ไม่รองรับ)'); return false; }
      if (f.size > max) { bad.push(f.name + ' (เกิน ' + Math.round(max/1048576) + ' MB)'); return false; }
      return true;
    });
    setFiles(fs => [...fs, ...add.filter(f => !fs.some(x => x.name === f.name && x.size === f.size))]);
    if (onError) onError(bad.length ? 'แนบไม่ได้: ' + bad.join(', ') : '');
  };
  const fmtSize = (n) => n >= 1048576 ? (n/1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n/1024)) + ' KB';
  return (
          <div style={{marginTop:16}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>{label} <span className="faint" style={{fontWeight:400}}>(ถ้ามี · เลือกได้หลายไฟล์)</span></label>
            <label className="vcenter" style={{gap:8,justifyContent:'center',padding:'12px',border:'1.5px dashed var(--line-2, var(--line))',borderRadius:10,cursor:disabled?'default':'pointer',fontSize:13,color:'var(--ink-2, inherit)'}}
              onDragOver={e=>e.preventDefault()} onDrop={e=>{ e.preventDefault(); if (!disabled) addFiles(e.dataTransfer.files); }}>
              <Icon name="upload" style={{width:16,height:16,color:'var(--maroon)'}}/> คลิกหรือลากไฟล์มาวาง — PDF, รูปภาพ, Word, Excel, ZIP
              <input type="file" multiple hidden disabled={disabled} accept={ATTACH_EXT.map(x=>'.'+x).join(',')}
                onChange={e=>{ addFiles(e.target.files); e.target.value=''; }}/>
            </label>
            {files.length > 0 && <div style={{display:'flex',flexDirection:'column',gap:4,marginTop:8}}>
              {files.map((f, i) => (
                <div key={f.name + i} className="vcenter between" style={{gap:8,padding:'6px 10px',background:'var(--surface-2)',borderRadius:8,fontSize:12.5}}>
                  <span className="vcenter" style={{gap:6,minWidth:0}}><Icon name="file" style={{width:14,height:14,flexShrink:0}}/>
                    <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.name}</span>
                    <span className="faint tiny" style={{flexShrink:0}}>{fmtSize(f.size)}</span></span>
                  <button className="icon-btn" style={{width:26,height:26}} disabled={disabled} title="นำออก"
                    onClick={()=>setFiles(fs => fs.filter((_, j) => j !== i))}><Icon name="x" style={{width:14,height:14}}/></button>
                </div>))}
              {hint && <div className="tiny faint">{hint}</div>}
            </div>}
          </div>
  );
}
/** อัปโหลดไฟล์ทีละไฟล์เข้าคลังสำนวน → คืน id ของไฟล์ */
async function uploadAttachFiles(c, files, setMsg) {
  const ids = [];
  for (let i = 0; i < files.length; i++) {
    if (setMsg) setMsg(`กำลังอัปโหลดไฟล์ ${i+1}/${files.length}…`);
    const r = await api.uploadCaseFile(c.id, files[i], c.cls || 'public');
    if (r && r.id) ids.push(r.id);
  }
  if (setMsg) setMsg('');
  return ids;
}

/* ---------------- ผอ.สำนัก พิจารณารายงานผล: สั่งสิ้นสุดการดำเนินการ / ส่งกลับ ผอ.กลุ่มแก้ไข ---------------- */
function BossDecisionModal({ c, mode, close, onDone }) {
  const isExt = mode === 'external';
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [agencies, setAgencies] = useState([]);
  const [agency, setAgency] = useState('');
  const [subs, setSubs] = useState([]);
  const [sub, setSub] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [upMsg, setUpMsg] = useState('');
  useEffect(() => { if (isExt) api.getLookups('external_agency').then(r => setAgencies(r || [])).catch(()=>{}); }, [isExt]);
  useEffect(() => {
    setSub(''); setSubs([]);
    if (agency) api.getLookupsSub('external_agency_sub', agency).then(r => setSubs(r || [])).catch(()=>{});
  }, [agency]);
  const submit = async () => {
    if (isExt && !agency) { setErr('กรุณาเลือกหน่วยงานที่จะส่งรายงาน'); return; }
    if (note.trim().length < 3) { setErr('กรุณาระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร'); return; }
    setSaving(true); setErr('');
    try {
      const ids = await uploadAttachFiles(c, files, setUpMsg);
      await api.caseReport({ action: isExt ? 'boss_external' : 'boss_return', case_id: c.id, note: note.trim(), file_ids: ids,
        ...(isExt ? { agency: sub ? `${agency} › ${sub}` : agency } : {}) });
      await onDone();
    } catch (e) { setErr(e.message); setUpMsg(''); }
    setSaving(false);
  };
  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name={isExt ? 'send' : 'flag'} style={{width:20,height:20,color:"var(--maroon)"}}/>
            <h3 style={{fontSize:17}}>{isExt ? 'ส่งรายงานให้หน่วยงานภายนอก' : 'ส่งกลับให้นิติกรแก้ไข'}</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:16}}><Icon name="info"/><div>
            {isExt
              ? <>เรื่องจะส่งต่อให้<b>หัวหน้าธุรการ</b>นำเอกสารส่งออกจากสำนัก เพื่อรอเลขาธิการคณะกรรมการการอาชีวศึกษาหรือผู้ทำหน้าที่แทนลงนาม — เมื่อบันทึกการลงนามแล้วเรื่องจะเสร็จสิ้น</>
              : <>ส่งรายงานกลับให้นิติกรผู้ดำเนินการ{c.lawyer_name ? <> (<b>{c.lawyer_name}</b>)</> : ''} แก้ไข<b>โดยตรง</b> ไม่ต้องผ่าน ผอ.กลุ่ม — รายงานฉบับแก้ไขจะเสนอตามขั้นตอนเดิม (ผอ.กลุ่ม → ผอ.สำนัก)</>}
          </div></div>
          {isExt && <div style={{display:'grid',gap:10,marginBottom:14}}>
            <div>
              <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>หน่วยงานต้นสังกัด <span style={{color:'var(--danger)'}}>*</span></label>
              <select className="input" value={agency} onChange={e=>setAgency(e.target.value)} disabled={saving} style={{width:'100%'}}>
                <option value="">— เลือกหน่วยงาน —</option>
                {agencies.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
              {agencies.length === 0 && <div className="tiny faint" style={{marginTop:4}}>ยังไม่มีรายชื่อหน่วยงาน — หัวหน้าธุรการเพิ่มได้ที่เมนู "ประเภท & รายชื่อหน่วยงาน"</div>}
            </div>
            {subs.length > 0 && <div>
              <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>หน่วยงานย่อย <span className="faint" style={{fontWeight:400}}>(ถ้ามี)</span></label>
              <select className="input" value={sub} onChange={e=>setSub(e.target.value)} disabled={saving} style={{width:'100%'}}>
                <option value="">— ส่งถึงหน่วยงานต้นสังกัด —</option>
                {subs.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
              </select>
            </div>}
          </div>}
          <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ข้อสั่งการ <span style={{color:'var(--danger)'}}>*</span></label>
          <textarea className="input" rows={5} value={note} onChange={e=>setNote(e.target.value)} disabled={saving}
            placeholder={isExt ? 'ระบุข้อสั่งการ/ความเห็นประกอบการส่งรายงาน (อย่างน้อย 3 ตัวอักษร)' : 'ระบุประเด็นที่ต้องแก้ไข/ข้อสั่งการใหม่ (อย่างน้อย 3 ตัวอักษร)'}
            style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
          <AttachFilesField files={files} setFiles={setFiles} disabled={saving} onError={setErr}
            label="ไฟล์แนบประกอบข้อสั่งการ" hint="ไฟล์จะถูกเก็บในคลังสำนวน และแสดงในการแจ้งเตือน/การเกษียน"/>
          {upMsg && <div className="tiny muted" style={{marginTop:10}}>{upMsg}</div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={saving} onClick={submit}>
            <Icon name="send" style={{width:16,height:16}}/> {saving ? 'กำลังส่ง…' : (isExt ? 'ส่งต่อหัวหน้าธุรการ' : 'ส่งกลับให้นิติกรแก้ไข')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- หัวหน้าธุรการ: บันทึกการลงนาม (เลขาธิการ กอศ. หรือผู้ทำหน้าที่แทน) → เสร็จสิ้น ---------------- */
function SignRecordModal({ c, close, onDone }) {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [name, setName] = useState('');
  const [pos, setPos] = useState('เลขาธิการคณะกรรมการการอาชีวศึกษา');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [upMsg, setUpMsg] = useState('');
  const POS_OPTS = ['เลขาธิการคณะกรรมการการอาชีวศึกษา', 'รองเลขาธิการคณะกรรมการการอาชีวศึกษา ปฏิบัติราชการแทน', 'ผู้ทำหน้าที่แทนเลขาธิการคณะกรรมการการอาชีวศึกษา'];
  useEffect(() => {
    api.getSendRecipients().then(r => { const ex = (r && r.executives) || []; if (ex.length) setName(n => n || ex[0]); }).catch(()=>{});
  }, []);
  const submit = async () => {
    if (name.trim().length < 2) { setErr('กรุณาระบุชื่อผู้ลงนาม'); return; }
    if (pos.trim().length < 2) { setErr('กรุณาระบุตำแหน่งผู้ลงนาม'); return; }
    if (!date) { setErr('กรุณาระบุวันที่ลงนาม'); return; }
    if (date > today) { setErr('วันที่ลงนามต้องไม่เป็นวันในอนาคต'); return; }
    setSaving(true); setErr('');
    try {
      const ids = await uploadAttachFiles(c, files, setUpMsg);
      await api.caseReport({ action:'hs_signed', case_id:c.id, sign_name:name.trim(), sign_position:pos.trim(), sign_date:date, note:note.trim(), file_ids:ids });
      await onDone();
    } catch (e) { setErr(e.message); setUpMsg(''); }
    setSaving(false);
  };
  const lbl = {fontSize:13,fontWeight:600,display:'block',marginBottom:6};
  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="checkCircle" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>บันทึกการลงนาม</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-warn" style={{marginBottom:16}}><Icon name="alert"/><div>
            เมื่อบันทึกการลงนามแล้ว เรื่อง/สำนวนนี้จะ<b>เสร็จสิ้นการดำเนินการ</b>{c.ext_agency ? <> · ส่งถึง <b>{c.ext_agency}</b></> : ''}
          </div></div>
          <div style={{display:'grid',gap:12}}>
            <div><label style={lbl}>ผู้ลงนาม <span style={{color:'var(--danger)'}}>*</span></label>
              <input className="input" style={{width:'100%'}} value={name} onChange={e=>setName(e.target.value)} disabled={saving} placeholder="ชื่อ–นามสกุลผู้ลงนาม"/></div>
            <div><label style={lbl}>ตำแหน่ง <span style={{color:'var(--danger)'}}>*</span></label>
              <input className="input" style={{width:'100%'}} value={pos} onChange={e=>setPos(e.target.value)} disabled={saving} list="sign-pos-opts"/>
              <datalist id="sign-pos-opts">{POS_OPTS.map(p => <option key={p} value={p}/>)}</datalist></div>
            <div><label style={lbl}>วันที่ลงนาม <span style={{color:'var(--danger)'}}>*</span></label>
              <input type="date" className="input" value={date} max={today} onChange={e=>setDate(e.target.value)} disabled={saving}/>
              {date && <span className="sm muted" style={{marginLeft:10}}>{thDate(date)}</span>}</div>
            <div><label style={lbl}>หมายเหตุ <span className="faint" style={{fontWeight:400}}>(ถ้ามี)</span></label>
              <textarea className="input" rows={3} value={note} onChange={e=>setNote(e.target.value)} disabled={saving}
                placeholder="เช่น เลขที่หนังสือส่ง" style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.6,fontSize:13}}/></div>
          </div>
          <AttachFilesField files={files} setFiles={setFiles} disabled={saving} onError={setErr}
            label="ไฟล์แนบ (เช่น หนังสือที่ลงนามแล้ว)" hint="ไฟล์จะถูกเก็บในคลังสำนวน"/>
          {upMsg && <div className="tiny muted" style={{marginTop:10}}>{upMsg}</div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={saving} onClick={submit}><Icon name="checkCircle" style={{width:16,height:16}}/> {saving ? 'กำลังบันทึก…' : 'บันทึก — เสร็จสิ้น'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- หัวหน้าธุรการ: เรื่องรอส่งหน่วยงานภายนอก / รอลงนาม ---------------- */
function ExternalSignQueue({ cases, openCase }) {
  const rows = (cases || []).filter(c => c.ext_sent_at && c.status !== 'closed' && c.status !== 'rejected')
    .sort((a, b) => String(a.ext_sent_at).localeCompare(String(b.ext_sent_at)));
  if (!rows.length) return null;
  return (
    <div className="card" style={{marginBottom:20}}>
      <div className="vcenter between" style={{padding:'14px 18px',borderBottom:'1px solid var(--line)'}}>
        <div className="vcenter" style={{gap:8}}><Icon name="send" style={{width:18,height:18,color:'var(--maroon)'}}/>
          <h3 style={{fontSize:15}}>ส่งรายงานหน่วยงานภายนอก — รอส่งออก / รอลงนาม</h3></div>
        <span className="badge badge-warn">{rows.length} เรื่อง</span>
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead><tr><th>สำนวน</th><th>เรื่อง</th><th>ส่งถึง</th><th>สถานะ</th><th>สั่งเมื่อ</th><th></th></tr></thead>
          <tbody>
            {rows.map(c => (
              <tr key={c.id} onClick={()=>openCase(c.id)} style={{cursor:'pointer'}}>
                <td><div className="code sm">{c.id}</div></td>
                <td style={{maxWidth:260}}><div style={{fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.subject}</div></td>
                <td className="sm">{c.ext_agency || '—'}</td>
                <td>{c.ext_dispatched_at
                  ? <IconTip ic="stamp" tone="info" label="ส่งออกแล้ว · รอลงนาม" desc="ส่งเอกสารถึงหน่วยงานภายนอกแล้ว รอบันทึกการลงนาม"/>
                  : <IconTip ic="send" tone="warn" label="รอส่งเอกสารออก" desc="ยังไม่ได้ส่งเอกสารออกไปยังหน่วยงานภายนอก"/>}</td>
                <td className="sm muted tnum">{thDate(String(c.ext_sent_at).slice(0,10))}</td>
                <td><button className="btn btn-primary btn-sm" onClick={e=>{ e.stopPropagation(); openCase(c.id); }}>ดำเนินการ</button></td>
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- รายงานผลรอ ผอ.สำนักพิจารณา (หน้าเรื่องรอพิจารณา) ---------------- */
function BossReportQueue({ cases, officers, openCase }) {
  const rows = (cases || []).filter(c => c.boss_since).sort((a, b) => String(a.boss_since).localeCompare(String(b.boss_since)));
  if (!rows.length) return null;
  return (
    <div className="card" style={{marginBottom:20}}>
      <div className="vcenter between" style={{padding:'14px 18px',borderBottom:'1px solid var(--line)'}}>
        <div className="vcenter" style={{gap:8}}><Icon name="file" style={{width:18,height:18,color:'var(--maroon)'}}/>
          <h3 style={{fontSize:15}}>รายงานผลรอพิจารณา</h3></div>
        <span className="badge badge-warn">{rows.length} เรื่อง</span>
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead><tr><th>สำนวน</th><th>เรื่อง</th><th>กลุ่มงาน</th><th>นิติกร</th><th>เสนอเมื่อ</th><th></th></tr></thead>
          <tbody>
            {rows.map(c => {
              const lw = c.lawyer ? officerById(officers || [], c.lawyer) : null;
              return (
                <tr key={c.id} onClick={()=>openCase(c.id)} style={{cursor:'pointer'}}>
                  <td><div className="code sm">{c.id}</div></td>
                  <td style={{maxWidth:260}}><div style={{fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.subject}</div></td>
                  <td>{c.assigned_group ? <span className="badge badge-info" style={{fontSize:11}}>{c.assigned_group}</span> : <span className="faint sm">—</span>}</td>
                  <td className="sm">{lw?.name || '—'}</td>
                  <td className="sm muted tnum">{thDate(String(c.boss_since).slice(0,10))}</td>
                  <td><button className="btn btn-primary btn-sm" onClick={e=>{ e.stopPropagation(); openCase(c.id); }}>
                    <Icon name="gavel" style={{width:14,height:14}}/> พิจารณา</button></td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReviseReportModal({ c, officers, close, onDone, action='revise', title='ส่งกลับให้แก้ไขรายงาน', intro=null }) {
  const wt = c.work_track === 'general' ? 'เจ้าหน้าที่ธุรการ' : 'นิติกร';
  const grp = c.assigned_group || null;
  const inGroup = grp ? (officers||[]).filter(o => o.group === grp) : [];
  let pool = inGroup.length ? inGroup : (officers||[]);
  const cur = (officers||[]).find(o => String(o.id) === String(c.lawyer));
  if (cur && !pool.some(o => String(o.id) === String(cur.id))) pool = [cur, ...pool];
  const [sel, setSel] = useState(c.lawyer || '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [files, setFiles] = useState([]);       // ไฟล์แนบประกอบการแก้ไข (หลายไฟล์)
  const [upMsg, setUpMsg] = useState('');
  const changed = sel && String(sel) !== String(c.lawyer || '');
  const submit = async () => {
    if (!sel) { setErr('กรุณาเลือก' + wt + 'ผู้ดำเนินการ'); return; }
    if (note.trim().length < 3) { setErr('กรุณาระบุประเด็นที่ต้องแก้ไขอย่างน้อย 3 ตัวอักษร'); return; }
    setSaving(true); setErr('');
    try {
      // อัปโหลดไฟล์เข้าคลังสำนวนก่อน แล้วอ้างถึงในการส่งกลับ
      const ids = await uploadAttachFiles(c, files, setUpMsg);
      await api.caseReport({ action, case_id:c.id, note:note.trim(), lawyer_id:sel, file_ids: ids });
      await onDone();
    }
    catch (e) { setErr(e.message); setUpMsg(''); }
    setSaving(false);
  };
  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="flag" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>{title}</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:16}}><Icon name="info"/><div>
            {intro || 'ส่งรายงานกลับเพื่อแก้ไข'} — ร่างรายงานเดิมยังอยู่ให้แก้ต่อได้ · ค่าเริ่มต้นคือ{wt}คนเดิม{c.lawyer_name ? <> (<b>{c.lawyer_name}</b>)</> : ''} หรือเลือก{wt}คนอื่นให้ดำเนินการต่อ
          </div></div>
          <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>{wt}ผู้ดำเนินการ <span style={{color:'var(--danger)'}}>*</span></label>
          <OfficerPicker value={sel} onChange={setSel} placeholder={"พิมพ์ชื่อ" + wt + "เพื่อค้นหา…"}
            items={pool.map(o => ({ id: o.id, name: o.name + (String(o.id) === String(c.lawyer) ? ' (คนเดิม)' : ''), init: o.init, sub: o.duty || o.role, load: o.load || 0 }))}/>
          {changed && <div className="tiny" style={{marginTop:6,color:'var(--sla-a)'}}>จะเปลี่ยนผู้ดำเนินการเป็นคนใหม่ — {c.lawyer_name || wt + 'คนเดิม'} จะได้รับแจ้งว่ามอบหมายให้ผู้อื่นดำเนินการต่อ</div>}
          <div style={{marginTop:16}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ประเด็นที่ต้องแก้ไข / ข้อสั่งการ <span style={{color:'var(--danger)'}}>*</span></label>
            <textarea className="input" rows={5} value={note} onChange={e=>setNote(e.target.value)}
              placeholder="ระบุสิ่งที่ต้องปรับแก้ในรายงาน (อย่างน้อย 3 ตัวอักษร)"
              style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
          </div>
          <AttachFilesField files={files} setFiles={setFiles} disabled={saving} onError={setErr}
            label={'ไฟล์แนบส่งกลับให้' + wt} hint={'ไฟล์จะถูกเก็บในคลังสำนวน และ' + wt + 'จะเห็นในรายการแจ้งเตือน/การเกษียน'}/>
          {upMsg && <div className="tiny muted" style={{marginTop:10}}>{upMsg}</div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" disabled={saving} onClick={submit}><Icon name="send" style={{width:16,height:16}}/> {saving ? 'กำลังส่ง…' : (changed ? 'ส่งให้ผู้ดำเนินการคนใหม่' : 'ส่งกลับให้แก้ไข')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal ยืนยันมอบหมายผู้ดำเนินการ (ผอ.สำนัก ส่งเรื่องให้ clerk — ล็อก) ---------------- */
function ConfirmAssignDoneModal({ c, officer, close, onConfirm }) {
  const [note, setNote] = useState(c.review_note || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const noteOk = note.trim().length >= 3;
  const submit = async () => {
    if (saving) return;
    if (!noteOk) { setErr('ยังกรอกไม่ครบ — ระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร'); return; }
    setSaving(true); setErr('');
    try { await onConfirm(note); }
    finally { setSaving(false); }
  };
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:440}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="checkCircle" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>ยืนยันมอบหมายผู้ดำเนินการ</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-warn" style={{marginBottom:14}}><Icon name="alert"/><div>
            เมื่อส่งเรื่องให้เจ้าหน้าที่แล้ว จะ<b>ไม่สามารถเปลี่ยนแปลงผู้ดำเนินการได้อีก</b> โปรดตรวจสอบให้แน่ใจก่อนยืนยัน
          </div></div>
          {(officer || c.assigned_group) && <div style={{background:'var(--surface-2)',borderRadius:8,padding:'12px 14px'}}>
            {c.assigned_group && <div style={{marginBottom: officer?12:0, paddingBottom: officer?12:0, borderBottom: officer?'1px solid var(--line)':'none'}}>
              <div className="faint tiny" style={{marginBottom:4,textTransform:'uppercase',letterSpacing:'.04em'}}>กลุ่มงานที่ได้รับมอบหมาย</div>
              <div style={{fontWeight:700,color:'var(--maroon)'}}>{c.assigned_group}</div>
            </div>}
            {officer && <>
              <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>ผู้ดำเนินการ</div>
              <div className="vcenter" style={{gap:12}}>
                <span className="avatar" style={{width:38,height:38}}>{officer.init}</span>
                <div><div style={{fontWeight:600}}>{officer.name}</div>{officer.role && <div className="muted sm">{officer.role}</div>}</div>
              </div>
            </>}
          </div>}
          <div style={{marginTop:14}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ข้อสั่งการ <span style={{color:'var(--danger)'}}>*</span></label>
            <textarea className="input" rows={3} value={note} onChange={e=>setNote(e.target.value)}
              placeholder="ระบุข้อสั่งการถึงผู้ดำเนินการ (อย่างน้อย 3 ตัวอักษร)"
              style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.6,fontSize:13}}/>
            {!noteOk && note.length > 0 && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>ข้อสั่งการต้องมีอย่างน้อย 3 ตัวอักษร</div>}
          </div>
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="checkCircle" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'ยืนยันมอบหมาย'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal ดูรายงานผลจากนิติกร (ผอ.กลุ่ม) ---------------- */
function ViewReportModal({ c, close, onForward, onRevise }) {
  // ดึงข้อมูลสำนวนล่าสุดเสมอ เพื่อให้เห็นไฟล์ที่ผู้ดำเนินการแนบมาล่าสุด (กันข้อมูลค้าง)
  const [full, setFull] = useState(c);
  useEffect(() => { api.getCase(c.id).then(setFull).catch(()=>{}); }, [c.id]);
  const isGen = full.work_track === 'general';
  const files = full.files || [];
  const [preview, setPreview] = useState(null);   // {url, filename} — เปิดดูรูป/PDF ในหน้าต่าง
  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="checkCircle" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>{isGen ? 'รายงานการดำเนินงาน' : 'รายงานผลการดำเนินการจากนิติกร'}</h3></div>
          <button className="icon-btn" onClick={close}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          {!isGen && full.lawyer_name && <div className="faint tiny" style={{marginBottom:10}}>โดย {full.lawyer_name}{full.lawyer_role ? ' · ' + full.lawyer_role : ''}</div>}
          <div style={{marginBottom:14}}>
            <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>ผลการดำเนินการ</div>
            <div style={{background:'var(--surface-2)',borderRadius:8,padding:'12px 14px',fontSize:13.5,whiteSpace:'pre-wrap',lineHeight:1.7}}>
              {full.report_note || <span className="faint">(รายงานผลโดยแนบไฟล์)</span>}
            </div>
          </div>
          <div>
            <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>ไฟล์แนบ ({files.length})</div>
            {files.length === 0
              ? <div className="faint sm">ไม่มีไฟล์แนบ</div>
              : <div style={{display:'flex',flexDirection:'column',gap:6}}>
                  {files.map((f,i)=>{
                    const base = window.__APP_BASE__ || '';
                    const url  = f.sn ? base + '/api/file.php?case=' + encodeURIComponent(f.sn) : null;
                    const ext  = ((f.sn || f.n || '').match(/\.([a-z0-9]+)$/i) || [,''])[1].toLowerCase();
                    const name = (f.n && f.n.replace(/^\.[a-z0-9]+$/i, '')) ? f.n : ('ไฟล์แนบ ' + (i+1) + (ext ? '.' + ext : ''));
                    const isImg = /^(jpe?g|png|gif|webp|bmp)$/.test(ext);
                    const canView = url && (isImg || ext === 'pdf');
                    const open = () => canView && setPreview({ url: url + '&inline=1', filename: name.match(/\.[a-z0-9]+$/i) ? name : name + '.' + ext });
                    return (
                      <div key={i} className="vcenter" style={{gap:8,background:'var(--surface-2)',borderRadius:6,padding:'6px 10px',fontSize:13}}>
                        {isImg && url
                          ? <img src={url + '&inline=1'} alt="" loading="lazy" onClick={open} style={{width:40,height:40,objectFit:'cover',borderRadius:5,border:'1px solid var(--line)',cursor:'pointer',flexShrink:0}}/>
                          : <Icon name="file" style={{width:15,height:15,color: ext === 'pdf' ? '#ef4444' : undefined,flexShrink:0}}/>}
                        <span onClick={open} title={canView ? 'คลิกเพื่อเปิดดู' : undefined}
                          style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',cursor: canView ? 'pointer' : undefined,color: canView ? 'var(--accent)' : undefined}}>{name}</span>
                        {f.s && <span className="faint tiny">{f.s}</span>}
                        {canView && <button type="button" className="icon-btn" style={{width:26,height:26}} title={isImg ? 'ดูรูปภาพ' : 'ดูไฟล์ PDF'} onClick={open}><Icon name="eye" style={{width:13,height:13}}/></button>}
                        {url && <a href={url} download={name} className="icon-btn" style={{width:26,height:26,display:'flex',alignItems:'center',justifyContent:'center'}} title="ดาวน์โหลด"><Icon name="download" style={{width:13,height:13}}/></a>}
                      </div>
                    );
                  })}
                </div>}
          </div>
        </div>
        <div className="modal-f" style={{flexWrap:'wrap',gap:8}}>
          {(onForward || onRevise) ? <>
            <button className="btn btn-outline" onClick={close} style={{marginRight:'auto'}}>ปิด</button>
            {onRevise && <button className="btn btn-outline" style={{borderColor:'var(--sla-a)',color:'var(--sla-a)'}} onClick={onRevise}>
              <Icon name="flag" style={{width:16,height:16}}/> ส่งกลับให้{isGen ? 'เจ้าหน้าที่' : 'นิติกร'}แก้ไข</button>}
            {onForward && <button className="btn btn-primary" onClick={onForward}>
              <Icon name="send" style={{width:16,height:16}}/> รายงาน ผอ.สำนัก</button>}
          </> : <button className="btn btn-primary" onClick={close}>ปิด</button>}
        </div>
      </div>
      {preview && <PdfModal url={preview.url} filename={preview.filename} onClose={()=>setPreview(null)}/>}
    </div>
  );
}

/* ---------------- Modal นิติกรรายงานผลการดำเนินการ (ข้อความ + แนบหลายไฟล์) ---------------- */
function ReportResultModal({ c, close, onDone, action='report', title='รายงานผลการดำเนินการ', submitLabel='บันทึกรายงาน', prefillOverride=null, infoText=null }) {
  const lt = c.work_track === 'general' ? 'หัวหน้าธุรการ' : 'ผอ.กลุ่ม';
  const [note, setNote] = useState(c.report_note || prefillOverride ||
    (c.work_track === 'general' ? 'เรียน หัวหน้าธุรการ\n' : ('เรียน ผู้อำนวยการ' + (c.assigned_group || '') + '\n')));
  const [files, setFiles] = useState([]); // File[]
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const canSubmit = (note.trim().length > 0 || files.length > 0) && !saving;

  const addFiles = (list) => setFiles(prev => [...prev, ...Array.from(list)]);
  const removeFile = (i) => setFiles(prev => prev.filter((_, idx) => idx !== i));

  const submit = async () => {
    if (saving) return;
    if (note.trim().length === 0 && files.length === 0) { setErr('ยังกรอกไม่ครบ — พิมพ์ผลการดำเนินการ หรือแนบไฟล์อย่างน้อย 1 ไฟล์'); return; }
    setSaving(true); setErr('');
    try {
      for (const f of files) { await api.uploadCaseFile(c.id, f, 'public'); }
      await api.caseReport({ action, case_id: c.id, note: note.trim(), file_count: files.length });
      await onDone();
    } catch(e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="checkCircle" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>{title}</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:14}}><Icon name="info"/><div>{infoText || <>บันทึกร่างรายงานผล (พิมพ์ข้อความ และ/หรือ แนบไฟล์หลายไฟล์) — แก้ไขได้จนกว่าจะกด “ส่งรายงานให้ {lt}”</>}</div></div>
          <div style={{marginBottom:14}}>
            <div className="vcenter between" style={{fontSize:13,fontWeight:600,marginBottom:6}}>
              <span>ผลการดำเนินการ</span>
              <AiAssistButton id={'case_report_' + action} title={title + ' — ' + c.id} label="AI ช่วยร่าง"
                fields={[{ key:'note', label:'ผลการดำเนินการ (บันทึกเสนอ)', hint:'ร่างบันทึกภาษาราชการ ขึ้นต้นด้วยคำขึ้นต้นเดิม สรุปข้อเท็จจริง ผลการดำเนินการ และข้อเสนอ — ห้ามแต่งข้อเท็จจริงที่ไม่มีในข้อมูล' }]}
                values={{ note }}
                inputHint="พิมพ์หรือพูดสาระสำคัญของผลการดำเนินการ เช่น ข้อเท็จจริงที่พบ สิ่งที่ได้ดำเนินการ ข้อเสนอ — AI จะเรียบเรียงเป็นบันทึกภาษาราชการ"
                context={async () => {
                  let memos = null; try { memos = await api.getCaseMemos(c.id); } catch (e) {}
                  return [`เรื่อง ${c.id}: ${c.subject || ''}`, c.agency && `หน่วยงานที่เกี่ยวข้อง: ${c.agency}`,
                    c.detail && `รายละเอียดเรื่อง: ${String(c.detail).slice(0, 3000)}`,
                    memos && `ข้อความเกษียน/ข้อสั่งการ: ${JSON.stringify(memos).slice(0, 4000)}`].filter(Boolean).join('\n');
                }}
                apply={p => { if (p.note !== undefined) setNote(p.note); }}/>
            </div>
            <textarea className="input" rows={5} value={note} onChange={e=>setNote(e.target.value)}
              placeholder="สรุปผลการดำเนินการตามข้อสั่งการ…"
              style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
          </div>
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ไฟล์แนบรายงาน</label>
            {(c.files||[]).length > 0 && <div style={{marginBottom:10}}>
              <div className="faint tiny" style={{marginBottom:6}}>ไฟล์ที่แนบไว้แล้ว (ในคลังสำนวน)</div>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                {(c.files||[]).map((f,i)=>{
                  const base = window.__APP_BASE__ || '';
                  const url  = f.sn ? base + '/api/file.php?case=' + encodeURIComponent(f.sn) : null;
                  return (
                    <div key={i} className="vcenter" style={{gap:6,background:'var(--surface-2)',borderRadius:6,padding:'6px 10px',fontSize:13}}>
                      <Icon name="file" style={{width:15,height:15}}/>
                      <span style={{flex:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.n}</span>
                      <span className="faint tiny">{f.s}</span>
                      {url && <a href={url} download={f.n} className="icon-btn" style={{width:26,height:26,display:'flex',alignItems:'center',justifyContent:'center'}} title="ดาวน์โหลด"><Icon name="download" style={{width:13,height:13}}/></a>}
                    </div>
                  );
                })}
              </div>
            </div>}
            <label className="faint tiny" style={{display:'block',marginBottom:4}}>แนบไฟล์เพิ่ม</label>
            <input type="file" multiple onChange={e=>{ addFiles(e.target.files); e.target.value=''; }}
              accept=".pdf,.jpg,.jpeg,.png,.zip,.docx,.xlsx"/>
            {files.length > 0 && <div style={{marginTop:10,display:'flex',flexDirection:'column',gap:6}}>
              {files.map((f,i)=>(
                <div key={i} className="between" style={{background:'var(--surface-2)',borderRadius:6,padding:'6px 10px'}}>
                  <span className="vcenter" style={{gap:6,fontSize:13,overflow:'hidden'}}><Icon name="file" style={{width:15,height:15}}/><span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.name}</span></span>
                  <button className="icon-btn" style={{width:26,height:26}} onClick={()=>removeFile(i)} disabled={saving}><Icon name="x" style={{width:13,height:13}}/></button>
                </div>
              ))}
            </div>}
          </div>
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="checkCircle" style={{width:16,height:16}}/> {saving?'กำลังบันทึก…':submitLabel}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal ยืนยันส่งรายงานผลให้ ผอ.กลุ่ม (ล็อกการแก้ไข) ---------------- */
function SendReportModal({ c, close, onDone, action='report_send', title=null, recipient=null }) {
  const lt = recipient || (c.work_track === 'general' ? 'หัวหน้าธุรการ' : 'ผอ.กลุ่ม');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (saving) return;
    setSaving(true); setErr('');
    try { await api.caseReport({ action, case_id: c.id }); await onDone(); }
    catch(e) { setErr(e.message); setSaving(false); }
  };
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:440}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="send" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>{title || ('ยืนยันส่งรายงานผลให้ ' + lt)}</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-warn" style={{marginBottom:14}}><Icon name="alert"/><div>เมื่อส่งรายงานแล้ว จะ<b>ไม่สามารถแก้ไขรายงานผลได้อีก</b> โปรดตรวจสอบให้แน่ใจก่อนยืนยัน</div></div>
          {c.report_note && <div style={{background:'var(--surface-2)',borderRadius:8,padding:'12px 14px'}}>
            <div className="faint tiny" style={{marginBottom:4}}>ผลการดำเนินการ</div>
            <div style={{fontSize:13,whiteSpace:'pre-wrap',lineHeight:1.6}}>{c.report_note}</div>
          </div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="send" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'ยืนยันส่งรายงาน'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal นิติกรเกษียนกลับให้ ผอ.กลุ่ม ทบทวน ---------------- */
function ReturnToDirModal({ c, close, onDone }) {
  const lt = c.work_track === 'general' ? 'หัวหน้าธุรการ' : 'ผอ.กลุ่ม';
  const [note, setNote] = useState(c.work_track === 'general' ? 'เรียน หัวหน้าธุรการ\n' : ('เรียน ผู้อำนวยการ' + (c.assigned_group || '') + '\n'));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const noteOk = note.trim().length >= 3;
  const submit = async () => {
    if (saving) return;
    if (!noteOk) { setErr('ยังกรอกไม่ครบ — ระบุข้อความอย่างน้อย 3 ตัวอักษร'); return; }
    setSaving(true); setErr('');
    try { await api.caseReport({ action:'return', case_id: c.id, note: note.trim() }); await onDone(); }
    catch(e) { setErr(e.message); setSaving(false); }
  };
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:480}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="flag" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>เกษียนกลับให้ {lt} ทบทวน</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-warn" style={{marginBottom:14}}><Icon name="alert"/><div>ส่งเรื่องกลับให้ {lt} พิจารณาเปลี่ยนผู้ดำเนินการหรือแก้ข้อสั่งการ (จะปลดล็อกการเปลี่ยนผู้ดำเนินการ)</div></div>
          <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ข้อความเกษียนกลับ <span style={{color:'var(--danger)'}}>*</span></label>
          <textarea className="input" rows={6} value={note} onChange={e=>setNote(e.target.value)}
            style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
          {!noteOk && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>กรุณาระบุข้อความอย่างน้อย 3 ตัวอักษร</div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="flag" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'เกษียนกลับ'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal เกษียนรายงานผลตามสายบังคับบัญชา ---------------- */
function ForwardUpModal({ c, close, onDone, action='forward_up', title='รายงานผู้อำนวยการสำนักนิติการ', info='ส่งรายงานผลจากนิติกรกลับให้เจ้าหน้าที่ธุรการเจ้าของเรื่อง เพื่อเกษียนต่อ ผอ.สำนัก', prefill='เรียน ผู้อำนวยการสำนักนิติการ\n', noteLabel='ความเห็น', requireExtra=false }) {
  const [note, setNote] = useState(prefill);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  // requireExtra: ต้องพิมพ์ความเห็น/ข้อสั่งการเพิ่มจากคำขึ้นต้นที่เติมไว้ให้
  const extra = note.trim().startsWith(prefill.trim()) ? note.trim().slice(prefill.trim().length).trim() : note.trim();
  const noteOk = note.trim().length >= 3 && (!requireExtra || extra.length >= 3);
  const submit = async () => {
    if (saving) return;
    if (!noteOk) { setErr('ยังกรอกไม่ครบ — ระบุ' + noteLabel + 'อย่างน้อย 3 ตัวอักษร'); return; }
    setSaving(true); setErr('');
    try { await api.caseReport({ action, case_id: c.id, note: note.trim() }); await onDone(); }
    catch(e) { setErr(e.message); setSaving(false); }
  };
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:480}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="send" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>{title}</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:14}}><Icon name="info"/><div>{info}</div></div>
          <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>{noteLabel} <span style={{color:'var(--danger)'}}>*</span></label>
          <textarea className="input" rows={6} value={note} onChange={e=>setNote(e.target.value)}
            style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
          {!noteOk && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>{requireExtra ? 'กรุณาพิมพ์' + noteLabel + 'ต่อจากคำขึ้นต้น อย่างน้อย 3 ตัวอักษร' : 'กรุณาระบุข้อความอย่างน้อย 3 ตัวอักษร'}</div>}
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="send" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'ส่งรายงาน'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal จัดทำหนังสือส่ง (หัวหน้าธุรการ → เลขาธิการ/หน่วยงานภายนอก) ---------------- */
function SendLetterModal({ c, close, onDone }) {
  const [recipient, setRecipient] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [execs, setExecs] = useState([]);
  const [agencies, setAgencies] = useState([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const addFiles = (list) => setFiles(prev => [...prev, ...Array.from(list)]);
  const removeFile = (i) => setFiles(prev => prev.filter((_, idx) => idx !== i));

  useEffect(() => {
    api.getSendRecipients()
      .then(r => { setExecs(r.executives || []); setAgencies(r.agencies || []); })
      .catch(() => {});
  }, []);

  const noteOk = note.trim().length >= 10;
  const canSubmit = recipient.trim() !== '' && noteOk && !saving;
  const isNewAgency = recipient.trim() !== '' &&
    !execs.includes(recipient.trim()) && !agencies.includes(recipient.trim());

  const submit = async () => {
    if (saving) return;
    const miss = [];
    if (recipient.trim() === '') miss.push('ระบุปลายทาง (ส่งถึง)');
    if (!noteOk)                 miss.push('ระบุรายละเอียดอย่างน้อย 10 ตัวอักษร');
    if (miss.length) { setErr('ยังกรอกไม่ครบ — ' + miss.join(' · ')); return; }
    setSaving(true); setErr('');
    try {
      for (const f of files) { await api.uploadCaseFile(c.id, f, 'public'); }
      await api.caseReport({ action:'hs_send_letter', case_id: c.id, recipient: recipient.trim(), note: note.trim(), file_count: files.length });
      await onDone();
    } catch(e) { setErr(e.message); setSaving(false); }
  };

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:500}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="send" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>จัดทำหนังสือส่ง</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-info" style={{marginBottom:14}}><Icon name="info"/><div>ส่งหนังสือถึงผู้บริหารระดับสูง (เลขาธิการ / รองเลขาธิการ สอศ.) หรือหน่วยงานภายนอก — พิมพ์ชื่อหน่วยงานใหม่ได้ ระบบจะบันทึกไว้ใช้ครั้งต่อไป</div></div>
          <div style={{marginBottom:14}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ส่งถึง <span style={{color:'var(--danger)'}}>*</span></label>
            <input className="input" list="send-letter-recipients" value={recipient}
              onChange={e=>setRecipient(e.target.value)}
              placeholder="พิมพ์เพื่อค้นหา หรือพิมพ์ชื่อหน่วยงานใหม่…" style={{width:'100%'}}/>
            <datalist id="send-letter-recipients">
              {execs.map((n,i)=><option key={'e'+i} value={n}>ผู้บริหารระดับสูง</option>)}
              {agencies.map((n,i)=><option key={'a'+i} value={n}>หน่วยงานภายนอก</option>)}
            </datalist>
            {isNewAgency && <div className="tiny" style={{color:'var(--warn)',marginTop:4}}>หน่วยงานใหม่ — ระบบจะบันทึก “{recipient.trim()}” ไว้ในรายการหน่วยงานภายนอก</div>}
          </div>
          <div>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>รายละเอียด <span style={{color:'var(--danger)'}}>*</span></label>
            <textarea className="input" rows={5} value={note} onChange={e=>setNote(e.target.value)}
              placeholder="ระบุรายละเอียดหนังสือส่ง (อย่างน้อย 10 ตัวอักษร)"
              style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
            {!noteOk && note.length > 0 && <div className="tiny" style={{color:'var(--danger)',marginTop:4}}>รายละเอียดต้องมีอย่างน้อย 10 ตัวอักษร</div>}
          </div>
          <div style={{marginTop:14}}>
            <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>แนบไฟล์หลักฐาน (แนบได้หลายไฟล์)</label>
            <input type="file" multiple onChange={e=>{ addFiles(e.target.files); e.target.value=''; }}
              accept=".pdf,.jpg,.jpeg,.png,.zip,.docx,.xlsx"/>
            {files.length > 0 && <div style={{marginTop:10,display:'flex',flexDirection:'column',gap:6}}>
              {files.map((f,i)=>(
                <div key={i} className="between" style={{background:'var(--surface-2)',borderRadius:6,padding:'6px 10px'}}>
                  <span className="vcenter" style={{gap:6,fontSize:13,overflow:'hidden'}}><Icon name="file" style={{width:15,height:15}}/><span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{f.name}</span></span>
                  <button className="icon-btn" style={{width:26,height:26}} onClick={()=>removeFile(i)} disabled={saving}><Icon name="x" style={{width:13,height:13}}/></button>
                </div>
              ))}
            </div>}
          </div>
          {err && <div className="notice notice-danger" style={{marginTop:12}}><Icon name="alert"/><div>{err}</div></div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="send" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'จัดทำหนังสือส่ง'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal ยืนยันการส่งเรื่องให้นิติกร (ล็อกการเปลี่ยน) ---------------- */
function SendToLawyerModal({ c, close, onConfirm }) {
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try { await onConfirm(); }
    finally { setSaving(false); }
  };
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:440}} onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="send" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>ยืนยันส่งเรื่องให้นิติกร</h3></div>
          <button className="icon-btn" onClick={close} disabled={saving}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          <div className="notice notice-warn" style={{marginBottom:14}}><Icon name="alert"/><div>
            เมื่อส่งเรื่องแล้ว จะ<b>ไม่สามารถเปลี่ยนนิติกรผู้ดำเนินการได้อีก</b> โปรดตรวจสอบให้แน่ใจก่อนยืนยัน
          </div></div>
          {c.lawyer_name && <div style={{background:'var(--surface-2)',borderRadius:8,padding:'12px 14px'}}>
            <div className="faint tiny" style={{marginBottom:6,textTransform:'uppercase',letterSpacing:'.04em'}}>นิติกรผู้ดำเนินการ</div>
            <div className="vcenter" style={{gap:12}}>
              <span className="avatar" style={{width:38,height:38}}>{c.lawyer_init}</span>
              <div><div style={{fontWeight:600}}>{c.lawyer_name}</div>{c.lawyer_role && <div className="muted sm">{c.lawyer_role}</div>}</div>
            </div>
            {c.lawyer_note && <div style={{marginTop:12,paddingTop:12,borderTop:'1px solid var(--line)'}}>
              <div className="faint tiny" style={{marginBottom:4}}>ข้อสั่งการ</div>
              <div style={{fontSize:13,whiteSpace:'pre-wrap',lineHeight:1.6}}>{c.lawyer_note}</div>
            </div>}
          </div>}
        </div>
        <div className="modal-f">
          <button className="btn btn-outline" onClick={close} disabled={saving}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}><Icon name="send" style={{width:16,height:16}}/> {saving?'กำลังส่ง…':'ยืนยันส่งเรื่อง'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Modal เกษียนเรื่องถึงผู้อำนวยการกลุ่ม ---------------- */
function ForwardToGroupModal({ c, close, onDone }) {
  const [preview, setPreview] = useState(null); // {recv_no, group_name, leader_name, has_prefix}
  const [loadErr, setLoadErr] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // {ok,msg,recv_no}

  useEffect(() => {
    api.previewGroupReceipt(c.id)
      .then(p => {
        setPreview(p);
        setNote('เรียน ผู้อำนวยการ' + (p.group_name || '') + '\n');
      })
      .catch(e => setLoadErr(e.message));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.issueGroupReceipt({ case_id: c.id, note: note.trim() || null });
      setResult({ ok: true, recv_no: res.recv_no });
    } catch(ex) {
      setResult({ ok: false, msg: ex.message });
    }
    setSaving(false);
  };

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(20,10,12,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:300,padding:24}}>
      <div style={{background:'var(--surface)',borderRadius:12,width:'100%',maxWidth:480,maxHeight:'90vh',display:'flex',flexDirection:'column',boxShadow:'0 8px 40px rgba(0,0,0,.35)'}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:'16px 20px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
          <div className="vcenter"><Icon name="flag" style={{width:20,height:20,color:'var(--maroon)'}}/><h3 style={{margin:0,fontSize:16,marginLeft:8}}>เกษียนเรื่องถึงผู้อำนวยการกลุ่ม</h3></div>
          <button className="icon-btn" onClick={close}><Icon name="x"/></button>
        </div>

        {result ? (
          <div style={{padding:'32px 24px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:16}}>
            {result.ok ? <>
              <div style={{width:60,height:60,borderRadius:'50%',background:'var(--ok-bg)',display:'grid',placeItems:'center'}}><Icon name="checkCircle" style={{width:30,height:30,color:'var(--ok)'}}/></div>
              <div><div style={{fontWeight:700,fontSize:16}}>เกษียนเรื่องสำเร็จ</div>
                <div className="muted sm" style={{marginTop:4}}>เลขรับภายในกลุ่ม <b className="code">{result.recv_no}</b></div></div>
              <button className="btn btn-primary" onClick={onDone}><Icon name="check" style={{width:15,height:15}}/> ปิด</button>
            </> : <>
              <div style={{width:60,height:60,borderRadius:'50%',background:'var(--danger-bg,#fef2f2)',display:'grid',placeItems:'center'}}><Icon name="alert" style={{width:30,height:30,color:'var(--danger)'}}/></div>
              <div className="notice notice-danger" style={{textAlign:'left'}}><Icon name="alert"/><div style={{fontSize:13}}>{result.msg}</div></div>
              <div className="vcenter" style={{gap:10}}>
                <button className="btn btn-ghost" onClick={close}>ปิด</button>
                <button className="btn btn-primary" onClick={()=>setResult(null)}>ลองอีกครั้ง</button>
              </div>
            </>}
          </div>
        ) : loadErr ? (
          <div style={{padding:'24px'}}><div className="notice notice-danger"><Icon name="alert"/><div>{loadErr}</div></div>
            <button className="btn btn-ghost btn-block" style={{marginTop:14}} onClick={close}>ปิด</button></div>
        ) : !preview ? (
          <SkeletonRows rows={5}/>
        ) : (
          <form onSubmit={submit} style={{display:'flex',flexDirection:'column',flex:1,minHeight:0,overflow:'hidden'}}>
            <div style={{padding:'16px 20px',display:'flex',flexDirection:'column',gap:14,overflowY:'auto',flex:1}}>
              {/* เลขรับที่จะได้รับ */}
              <div style={{background:'var(--surface-2)',borderRadius:8,padding:'12px 14px'}}>
                <div className="faint tiny" style={{marginBottom:3}}>เลขรับภายในกลุ่ม {preview.group_name} ที่เรื่องนี้จะได้รับ</div>
                <div style={{fontFamily:'monospace',fontWeight:700,fontSize:18,letterSpacing:'.04em',color:'var(--maroon)'}}>{preview.recv_no}</div>
                {!preview.has_prefix && <div className="tiny" style={{color:'var(--warn)',marginTop:4}}>⚠ กลุ่มนี้ยังไม่ได้ตั้ง PREFIX — admin ตั้งได้ในจัดการกลุ่ม</div>}
                {preview.leader_name && <div className="faint tiny" style={{marginTop:4}}>เสนอถึง: {preview.leader_name}</div>}
              </div>
              {/* ข้อความเกษียน */}
              <div>
                <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:6}}>ข้อความเกษียน</label>
                <textarea className="input" rows={6} value={note} onChange={e=>setNote(e.target.value)}
                  style={{width:'100%',resize:'vertical',fontFamily:'inherit',lineHeight:1.7,fontSize:13}}/>
              </div>
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end',padding:'14px 20px',borderTop:'1px solid var(--line)',flexShrink:0}}>
              <button type="button" className="btn btn-ghost" onClick={close} disabled={saving}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={saving}><Icon name="flag" style={{width:14,height:14}}/> {saving?'กำลังบันทึก…':'เกษียน'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function AssignModal({ c, officers, close, onAssign }) {
  // รายชื่อจากทะเบียนบุคลากร (officers ที่ active) — กลุ่มเดียวกับเรื่องขึ้นก่อน
  const caseGroup = c?.group || c?.group_name || '';
  const allUsers = (officers || [])
    .filter(o => o.active === undefined || Number(o.active) === 1)
    .map(o => ({ id: o.id, officer_id: o.id, display_name: o.name, init: o.init, group_name: o.group || o.group_name, job_title: o.role || o.job_title, load: o.load }))
    .sort((a, b) => ((b.group_name === caseGroup) - (a.group_name === caseGroup)) || (a.group_name || '').localeCompare(b.group_name || '', 'th') || (a.display_name || '').localeCompare(b.display_name || '', 'th'));

  const [sel, setSel] = useState(c?.assignee_id ? String(c.assignee_id) : '');

  return (
    <div className="overlay">
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="gavel" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>เลือกผู้ดำเนินการ</h3></div>
          <button className="icon-btn" onClick={close}><Icon name="x"/></button>
        </div>
        <div className="modal-b">
          {allUsers.length === 0
            ? <div className="faint sm" style={{padding:'16px 0',textAlign:'center'}}>ไม่พบบุคลากรในระบบ</div>
            : <OfficerPicker value={sel} onChange={v => setSel(v ? String(v) : '')} autoFocus
                items={allUsers.map(u => ({ id: String(u.id), name: u.display_name, init: u.init, sub: u.job_title, badge: u.group_name, load: u.load || 0 }))}/>
          }
        </div>
        <div className="modal-f">
          {!sel && <div className="tiny" style={{color:'var(--danger)',alignSelf:'center',marginRight:'auto'}}>กรุณาเลือกผู้ดำเนินการก่อน</div>}
          <button className="btn btn-outline" onClick={close}>ยกเลิก</button>
          <button className="btn btn-primary" onClick={()=>{
            if (!sel) return;
            const user = allUsers.find(u => String(u.id) === sel);
            onAssign(user?.officer_id || sel);
          }}><Icon name="check" style={{width:16,height:16}}/> ยืนยันการแต่งตั้ง</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- นำเข้าเรื่องจากเอกสาร ---------------- */
/* ---- จัดการรายชื่อประเภทหน่วยงาน / หน่วยงานที่ส่งเรื่อง ----
   Admin + หัวหน้าธุรการ แก้/ลบได้ทุกรายการ · ผู้ใช้อื่นแก้/ลบได้เฉพาะรายการที่ตัวเองเพิ่ม (API ตรวจสิทธิ์ซ้ำ) */
const CHANNEL_MGR_CFG = {
  typeCat: 'channel_type', itemCat: 'channel_item',
  typeTitle: 'ประเภทหน่วยงาน', itemTitle: 'หน่วยงานที่ส่งเรื่อง',
  addType: 'เพิ่มประเภทหน่วยงาน…', pickType: 'เลือกประเภทหน่วยงานทางซ้าย', emptyItems: 'ยังไม่มีหน่วยงานในประเภทนี้',
  removeTypeNote: 'หน่วยงานในประเภทนี้จะไม่แสดงในรายการเลือกด้วย', hideOther: true,
};
const EXT_AGENCY_MGR_CFG = {
  typeCat: 'external_agency', itemCat: 'external_agency_sub',
  typeTitle: 'หน่วยงานต้นสังกัด', itemTitle: 'หน่วยงานย่อย',
  addType: 'เพิ่มหน่วยงานต้นสังกัด…', pickType: 'เลือกหน่วยงานต้นสังกัดทางซ้าย', emptyItems: 'ไม่มีหน่วยงานย่อย (ส่งถึงหน่วยงานต้นสังกัดโดยตรง)',
  removeTypeNote: 'หน่วยงานย่อยของหน่วยงานนี้จะไม่แสดงในรายการเลือกด้วย', hideOther: false,
};
function ChannelManager({ initialType, page, cfg = CHANNEL_MGR_CFG }) {
  const [types, setTypes]     = useState([]);
  const [selType, setSelType] = useState(initialType || "");
  const [items, setItems]     = useState([]);
  const [editId, setEditId]   = useState(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy]       = useState(false);
  const [err, setErr]         = useState("");
  const [newType, setNewType] = useState("");
  const [newItem, setNewItem] = useState("");

  const notOther = (r) => cfg.hideOther ? (r || []).filter(x => x.name !== "อื่น ๆ") : (r || []);
  const loadTypes = () => api.getLookups(cfg.typeCat).then(r => setTypes(notOther(r))).catch(e => setErr(e.message));
  const loadItems = (t) => t ? api.getLookupsSub(cfg.itemCat, t).then(r => setItems(notOther(r))).catch(e => setErr(e.message)) : setItems([]);
  useEffect(() => { loadTypes(); }, []);
  useEffect(() => { loadItems(selType); setEditId(null); }, [selType]);

  const run = async (fn) => { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e.message || "เกิดข้อผิดพลาด"); } setBusy(false); };
  const saveEdit = (row, isType) => run(async () => {
    const name = editName.trim();
    if (!name || name === row.name) { setEditId(null); return; }
    await api.updateLookup(row.id, { name });
    setEditId(null);
    if (isType) { await loadTypes(); if (selType === row.name) setSelType(name); }
    else await loadItems(selType);
  });
  const addType = () => run(async () => {
    const name = newType.trim(); if (!name) return;
    await api.createLookup({ category: cfg.typeCat, name });
    setNewType(""); await loadTypes(); setSelType(name);
  });
  const addItem = () => run(async () => {
    const name = newItem.trim(); if (!name || !selType) return;
    await api.createLookup({ category: cfg.itemCat, name, sub_category: selType });
    setNewItem(""); await loadItems(selType);
  });
  const remove = (row, isType) => {
    if (!confirm(`ลบ "${row.name}" ออกจากรายการ?` + (isType ? "\n\n" + cfg.removeTypeNote : ""))) return;
    run(async () => {
      await api.deleteLookup(row.id);
      if (isType) { if (selType === row.name) setSelType(""); await loadTypes(); }
      else await loadItems(selType);
    });
  };

  // เรียกเป็นฟังก์ชัน (ไม่ใช่ <Row/>) เพื่อไม่ให้ช่องแก้ชื่อหลุดโฟกัสทุกครั้งที่พิมพ์
  const renderRow = (row, isType) => (
    <React.Fragment key={row.id}>
    <div className="vcenter between" style={{gap:8,padding:"8px 10px",borderBottom:"1px solid var(--line)",background:isType && selType===row.name ? "var(--surface-2)" : "transparent"}}>
      {editId === row.id ? (
        <input className="input" style={{flex:1}} autoFocus value={editName} onChange={e => setEditName(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") saveEdit(row, isType); }}/>
      ) : (
        <div style={{flex:1,minWidth:0,cursor:isType?"pointer":"default"}} onClick={() => isType && setSelType(row.name)}>
          <div className="sm" style={{fontWeight:isType && selType===row.name ? 600 : 400}}>{row.name}</div>
          <div className="tiny faint">{row.created_by_name ? "เพิ่มโดย " + row.created_by_name : "รายการตั้งต้นของระบบ"}</div>
        </div>
      )}
      {row.can_edit && (editId === row.id ? (
        <div className="vcenter" style={{gap:4}}>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => saveEdit(row, isType)}>บันทึก</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setEditId(null)}>ยกเลิก</button>
        </div>
      ) : (
        <div className="vcenter" style={{gap:2}}>
          <button className="icon-btn" title="แก้ไขชื่อ" style={{width:30,height:30}} disabled={busy} onClick={() => { setEditId(row.id); setEditName(row.name); }}><Icon name="edit" style={{width:14,height:14}}/></button>
          <button className="icon-btn" title="ลบ" style={{width:30,height:30,color:"var(--danger)"}} disabled={busy} onClick={() => remove(row, isType)}><Icon name="trash" style={{width:14,height:14}}/></button>
        </div>
      ))}
    </div>
    </React.Fragment>
  );

  const listH = page ? "calc(100vh - 330px)" : 340;
  const addRow = (val, setVal, onAdd, ph, disabled) => (
    <div className="vcenter" style={{gap:6,padding:"8px 10px",borderTop:"1px solid var(--line)",background:"var(--surface)"}}>
      <input className="input" style={{flex:1,height:34,fontSize:13.5}} placeholder={ph} value={val} disabled={disabled || busy}
        onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === "Enter") onAdd(); }}/>
      <button type="button" className="btn btn-outline btn-sm" disabled={disabled || busy || !val.trim()} onClick={onAdd}><Icon name="plus" style={{width:14,height:14}}/> เพิ่ม</button>
    </div>
  );
  return (
    <div style={{display:"flex",flexDirection:"column",gap:12}}>
      {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
      <div className="faint tiny">ผู้ดูแลระบบและหัวหน้าธุรการแก้ไข/ลบได้ทุกรายการ · ผู้ใช้อื่นแก้ไข/ลบได้เฉพาะรายการที่ตัวเองเพิ่ม · รายการที่ลบจะไม่แสดงในตัวเลือก แต่เรื่องเดิมยังเก็บชื่อไว้</div>
      <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:14}}>
        <div style={{border:"1px solid var(--line)",borderRadius:8,overflow:"hidden",display:"flex",flexDirection:"column",background:"var(--surface)"}}>
          <div className="sm" style={{fontWeight:600,padding:"8px 10px",background:"var(--surface-2)"}}>{cfg.typeTitle} <span className="faint" style={{fontWeight:400}}>({types.length})</span></div>
          <div style={{maxHeight:listH,minHeight:page?240:undefined,overflowY:"auto",flex:1}}>
            {types.length === 0 && <div className="faint sm" style={{padding:10}}>ยังไม่มีรายการ</div>}
            {types.map(t => renderRow(t, true))}
          </div>
          {addRow(newType, setNewType, addType, cfg.addType)}
        </div>
        <div style={{border:"1px solid var(--line)",borderRadius:8,overflow:"hidden",display:"flex",flexDirection:"column",background:"var(--surface)"}}>
          <div className="sm" style={{fontWeight:600,padding:"8px 10px",background:"var(--surface-2)"}}>{cfg.itemTitle}{selType ? " — " + selType : ""}{selType && <span className="faint" style={{fontWeight:400}}> ({items.length})</span>}</div>
          <div style={{maxHeight:listH,minHeight:page?240:undefined,overflowY:"auto",flex:1}}>
            {!selType && <div className="faint sm" style={{padding:10}}>{cfg.pickType}</div>}
            {selType && items.length === 0 && <div className="faint sm" style={{padding:10}}>{cfg.emptyItems}</div>}
            {items.map(i => renderRow(i, false))}
          </div>
          {addRow(newItem, setNewItem, addItem, selType ? `เพิ่ม${cfg.itemTitle}ใน "${selType}"…` : "เลือกทางซ้ายก่อน", !selType)}
        </div>
      </div>
    </div>
  );
}

function ChannelManageModal({ initialType, onClose }) {
  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:760}}>
        <div className="modal-h">
          <h3 style={{fontSize:17}}>จัดการรายชื่อหน่วยงาน</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b"><ChannelManager initialType={initialType}/></div>
        <div className="modal-f"><button className="btn btn-primary" onClick={onClose}>เสร็จสิ้น</button></div>
      </div>
    </div>
  );
}

/* หน้าเมนู "ประเภท & รายชื่อหน่วยงาน" (admin + หัวหน้าธุรการ) */
/* mode: "channel" = หน่วยงานที่ส่งเรื่อง · "external" = หน่วยงานภายนอกที่ ผอ.สำนักส่งรายงานไป (แยกเป็นแท็บหลักคนละหน้า) */
function ChannelManagePage({ mode = 'channel' }) {
  const ext = mode === 'external';
  return (
    <div className="fade-in">
      <PageHead title={ext ? "หน่วยงานภายนอก (ส่งรายงาน)" : "หน่วยงานที่ส่งเรื่อง"}
        sub={ext ? "ประเภทและรายชื่อหน่วยงานภายนอกที่ ผอ.สำนักส่งรายงานผลไป (มีหน่วยงานย่อยได้)" : "ประเภทและรายชื่อหน่วยงานที่ส่งเรื่องเข้ามา (มีหน่วยงานย่อยได้)"}/>
      {ext ? <ChannelManager key="ext" page cfg={EXT_AGENCY_MGR_CFG}/> : <ChannelManager key="ch" page/>}
    </div>
  );
}

/* ── SLA ตอนนำเข้าเรื่อง: สรุปค่าที่กรอก (รวมวัน, วันครบกำหนดโดยประมาณ, ค่าที่ต่างจากระบบ) ── */
function slaSummary(sla, vals) {
  const steps = (sla && sla.steps) || [];
  const cap = !!(sla && sla.cap_to_system);
  const num = k => parseInt(vals[k], 10);
  const maxOf = s => cap ? s.days_allowed : 3650;
  const badKey = s => !(num(s.step_key) >= 1 && num(s.step_key) <= maxOf(s));
  const bad = !!(sla && sla.can_edit) && steps.some(badKey);
  const total = steps.reduce((a, s) => a + (num(s.step_key) || 0), 0);
  const totalDef = steps.reduce((a, s) => a + s.days_allowed, 0);
  const changed = !!(sla && sla.can_edit) && steps.some(s => num(s.step_key) !== s.days_allowed);
  const override = {}; steps.forEach(s => { override[s.step_key] = num(s.step_key); });
  const due = new Date(); due.setDate(due.getDate() + total);
  const dueIso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
  return { steps, cap, bad, badKey, maxOf, total, totalDef, changed, override, dueIso };
}

function ImportSlaPanel({ group, groups = [], setGroup, sla, vals, setVals }) {
  const [open, setOpen] = useState(false);
  const ready = !!(group && sla && sla.steps && sla.steps.length);
  const info = ready ? slaSummary(sla, vals) : null;
  const editable = !!(sla && sla.can_edit);
  const reset = () => { const v = {}; info.steps.forEach(s => { v[s.step_key] = String(s.days_allowed); }); setVals(v); };
  const show = open || (info && info.bad);   // ค่าผิด → เปิดค้างไว้ให้เห็น

  let body;
  if (!group) body = (
    <div style={{padding:'12px 14px',display:'grid',gap:8}}>
      <div className="sm muted">กรอบเวลา SLA ขึ้นกับสายงานของกลุ่มงานที่รับผิดชอบ — เลือกกลุ่มงานเพื่อดูและปรับจำนวนวัน (ช่องเดียวกับในขั้นที่ 2)</div>
      <select className="select" style={{maxWidth:360}} value="" onChange={e => setGroup(e.target.value)}>
        <option value="">— เลือกกลุ่มงาน —</option>
        {groups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}
      </select>
    </div>
  );
  else if (!sla || sla.loading) body = <div style={{padding:'12px 14px'}}><SkeletonRows rows={3}/></div>;
  else if (sla.error) body = <div style={{padding:'12px 14px'}}><div className="notice notice-warn" style={{margin:0}}><Icon name="alert"/><div>{sla.error}</div></div></div>;
  else if (!info) body = <div className="sm muted" style={{padding:'12px 14px'}}>ยังไม่มีการตั้งค่าขั้นตอน SLA สำหรับกลุ่มงานนี้</div>;
  else body = <>
    <div className="vcenter between" style={{gap:10,flexWrap:'wrap',padding:'8px 14px',borderBottom:'1px solid var(--line)'}}>
      <span className="sm">กลุ่มงาน <b>{group}</b> <span className="badge" style={{fontSize:11,marginLeft:4}}>{sla.work_track === 'general' ? 'สายงานบริหารทั่วไป' : 'สายงานนิติการ'}</span></span>
      <span className="sm">รวม <b className="tnum">{info.total}</b> วัน
        {info.changed && <span className="faint"> (ค่าระบบ {info.totalDef})</span>}
        <span className="faint"> · ครบกำหนดประมาณ <b style={{color:'var(--ink)'}}>{thDate(info.dueIso)}</b></span></span>
    </div>
    <table className="tbl" style={{fontSize:13.5,margin:0}}>
      <thead><tr><th>ขั้นตอน</th><th style={{width:90,textAlign:'center'}}>ค่าระบบ</th><th style={{width:130,textAlign:'center'}}>เรื่องนี้ (วัน)</th></tr></thead>
      <tbody>{info.steps.map(s => {
        const v = parseInt(vals[s.step_key], 10);
        const diff = v !== s.days_allowed, isBad = editable && info.badKey(s);
        return (
          <tr key={s.step_key}>
            <td>{s.label}</td>
            <td className="tnum faint" style={{textAlign:'center'}}>{s.days_allowed}</td>
            <td style={{textAlign:'center'}}>
              {editable
                ? <input className="input tnum" type="number" min={1} max={info.maxOf(s)} value={vals[s.step_key] ?? ''}
                    onChange={e => setVals(x => ({ ...x, [s.step_key]: e.target.value }))}
                    title={info.cap ? `ไม่เกิน ${s.days_allowed} วันตาม SLA ของระบบ` : undefined}
                    style={{width:90,textAlign:'center',padding:'6px 8px',fontWeight:diff?700:400,
                      borderColor:isBad?'var(--danger)':diff?'var(--maroon)':undefined,
                      background:isBad?'var(--danger-bg)':undefined}}/>
                : <span className="tnum">{s.days_allowed}</span>}
            </td>
          </tr>
        );
      })}</tbody>
    </table>
    {editable && (
      <div className="vcenter between" style={{gap:10,flexWrap:'wrap',padding:'8px 14px',borderTop:'1px solid var(--line)'}}>
        <span className={'tiny ' + (info.bad ? '' : 'faint')} style={info.bad ? {color:'var(--danger)'} : undefined}>
          {info.cap
            ? (info.bad ? 'จำนวนวันต้องอยู่ระหว่าง 1 วัน ถึงค่าของระบบ' : 'ปรับจำนวนวันของเรื่องนี้ได้ ไม่เกินค่า SLA ของระบบ · บันทึกใน audit log')
            : (info.bad ? 'จำนวนวันต้องอยู่ระหว่าง 1 ถึง 3650' : 'ปรับจำนวนวันของเรื่องนี้ได้ (ไม่กระทบเรื่องอื่น) · บันทึกใน audit log')}
        </span>
        {info.changed && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>คืนค่าระบบ</button>}
      </div>
    )}
  </>;

  return (
    <div style={{border:'1px solid var(--line)',borderRadius:'var(--r-md)',overflow:'hidden'}}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={!!show}
        className="vcenter between" style={{width:'100%',gap:10,flexWrap:'wrap',padding:'10px 14px',background:'var(--surface-2)',
          border:'none',borderBottom: show ? '1px solid var(--line)' : 'none',cursor:'pointer',color:'inherit',textAlign:'left',font:'inherit'}}>
        <span className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
          <Icon name="clock" style={{width:16,height:16,color:'var(--maroon)'}}/>
          <b style={{fontSize:14}}>กรอบเวลา SLA ของเรื่องนี้</b>
          {info && info.changed
            ? <span className="badge badge-maroon" style={{fontSize:11}}>ปรับเฉพาะเรื่อง · รวม {info.total} วัน (ค่าระบบ {info.totalDef})</span>
            : <span className="badge badge-ok" style={{fontSize:11}}>ใช้ค่า SLA ตามค่าของระบบ{info ? ` · รวม ${info.total} วัน` : ''}</span>}
        </span>
        <span className="vcenter sm" style={{gap:4,color:'var(--maroon)',fontWeight:600,marginLeft:'auto'}}>
          {show ? 'ยุบ' : (editable || !sla || !sla.steps ? 'เปิดเพื่อแก้ไข' : 'ดูรายละเอียด')}
          <Icon name="chevD" style={{width:15,height:15,transform:show?'rotate(180deg)':undefined,transition:'transform .15s'}}/>
        </span>
      </button>
      {show && <div className="fade-in">{body}</div>}
    </div>
  );
}

function ImportDocument({ back }) {
  const [d, setD] = useState({
    subject:"", group:"", channelType:"", channelItem:"",
    agency:"", priority:"ปกติ", cls:"public",
    complainant:"", address:"", contact:"", detail:"", files:[], origNo:"",
  });
  const set = (k,v) => setD(s=>({...s,[k]:v}));
  const [step, setStep] = useState(0);   // แบบขั้นตอน: 0 ข้อมูลหนังสือ · 1 รายละเอียด · 2 เอกสารแนบ · 3 ผู้ร้อง & บันทึก

  const [groups,       setGroups]       = useState([]);
  const [channelTypes, setChannelTypes] = useState([]);
  const [showChannelMgr, setShowChannelMgr] = useState(false);
  const [channelItems, setChannelItems] = useState([]);
  const [newTypeName,  setNewTypeName]  = useState("");
  const [newItemName,  setNewItemName]  = useState("");
  const [savingType,   setSavingType]   = useState(false);
  const [savingItem,   setSavingItem]   = useState(false);

  const fileRef = React.useRef();
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState("");

  const [done,    setDone]    = useState(false);
  const [saving,  setSaving]  = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [nextId,  setNextId]  = useState('');
  const [showConfirm, setShowConfirm] = useState(false);   // false | 'case' | 'circular'
  const [createdId, setCreatedId] = useState('');
  const [circDone, setCircDone]   = useState(null);          // {id, notified} เมื่อเวียนหนังสือสำเร็จ

  const submitCircular = async () => {
    setSaving(true); setSaveErr("");
    try {
      const res = await api.createCircular({
        subject: d.subject, detail: d.detail,
        channel: channelFull || null, agency: d.agency || null, priority: d.priority,
        orig_doc_no: d.origNo.trim() || null,
        tmp_files: d.files.map(f=>({tmp:f.tmp,orig:f.n,size:f.s})),
      });
      setShowConfirm(false);
      setCircDone(res);
    } catch(e) { setSaveErr(e.message); }
    finally { setSaving(false); }
  };

  const submitCase = async () => {
    setSaving(true); setSaveErr("");
    try {
      const res = await api.createCase({
        subject: d.subject, track: 'general', cat: d.group,
        channel: channelFull || 'หนังสือราชการ',
        agency: d.agency, priority: d.priority, cls: d.cls,
        complainant: d.complainant || null,
        contact: [d.address, d.contact].filter(Boolean).join(' | ') || null,
        detail: d.detail, identity: 'staff', orig_doc_no: d.origNo.trim() || null,
        tmp_files: d.files.map(f=>({tmp:f.tmp,orig:f.n,size:f.s})),
        ...(slaInfo.changed ? { sla_override: slaInfo.override } : {}),
      });
      setCreatedId((res && (res.id || (res.case && res.case.id))) || '');
      setShowConfirm(false);
      setDone(true);
    } catch(e) { setSaveErr(e.message); }
    finally { setSaving(false); }
  };

  // SLA ตามกลุ่มงานที่เลือก (ขั้นตอน common + สายงานของกลุ่ม) และค่าที่ปรับเฉพาะเรื่องนี้
  const [sla, setSla]         = useState(null);   // null | {loading} | {work_track, steps, can_edit, cap_to_system} | {error}
  const [slaVals, setSlaVals] = useState({});
  React.useEffect(() => {
    if (!d.group) { setSla(null); setSlaVals({}); return; }
    let alive = true;
    setSla({ loading: true });
    api.getSlaStepsForGroup(d.group).then(r => {
      if (!alive) return;
      setSla(r);
      const v = {}; (r.steps || []).forEach(s => { v[s.step_key] = String(s.days_allowed); }); setSlaVals(v);
    }).catch(e => alive && setSla({ error: e.message || 'โหลด SLA ไม่สำเร็จ' }));
    return () => { alive = false; };
  }, [d.group]);

  React.useEffect(() => {
    api.getGroups().then(setGroups).catch(()=>{});
    api.getChannelTypes().then(rows=>setChannelTypes(rows.filter(r=>r.name!=='อื่น ๆ'))).catch(()=>{});
    api.getNextCaseId().then(r=>setNextId(r.next_case_id||'')).catch(()=>{});
  }, []);

  const aiItemRef = React.useRef(null);   // หน่วยงานที่ส่งเรื่องที่ AI เสนอ — เลือกให้หลังโหลดรายการของประเภทนั้นเสร็จ
  React.useEffect(() => {
    if (!d.channelType || d.channelType==='__other__') { setChannelItems([]); set("channelItem",""); return; }
    api.getChannelItems(d.channelType).then(rows=>{
      const list = rows.filter(r=>r.name!=='อื่น ๆ');
      const want = aiItemRef.current; aiItemRef.current = null;
      setChannelItems(list); set("channelItem", want && list.some(r=>r.name===want) ? want : "");
    }).catch(()=>{});
  }, [d.channelType]);

  // ผู้ช่วย AI — ช่องของแบบฟอร์มนำเข้า
  const aiFields = [
    { key:"origNo",      label:"เลขหนังสือเดิม", hint:"เลขที่หนังสือบนเอกสารต้นทาง เช่น ศธ 0601/1234" },
    { key:"channelType", label:"ประเภทหน่วยงานที่ส่ง", options: channelTypes.map(t=>t.name) },
    { key:"channelItem", label:"หน่วยงานที่ส่งเรื่อง", hint:"ชื่อหน่วยงานผู้ส่งตามรายการของประเภทที่เลือก", options: channelItems.length && d.channelType && d.channelType!=='__other__' ? channelItems.map(i=>i.name) : undefined },
    { key:"priority",    label:"ระดับความเร่งด่วน", options:["ปกติ","ด่วน","ด่วนมาก","ด่วนที่สุด"] },
    { key:"cls",         label:"ชั้นความลับ", options: Object.entries(CLASS).map(([k,v])=>({value:k,label:v.l})) },
    { key:"subject",     label:"หัวข้อเรื่อง", hint:"สรุปเรื่องสั้น กระชับ แบบภาษาราชการ" },
    { key:"group",       label:"กลุ่มงานที่รับผิดชอบ", options: groups.map(g=>g.name) },
    { key:"agency",      label:"หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง" },
    { key:"detail",      label:"รายละเอียด", hint:"เนื้อหาโดยสรุปจากเอกสาร" },
    { key:"complainant", label:"ชื่อผู้ร้อง/ต้นเรื่อง", hint:"เว้นว่างถ้าไม่ปรากฏหรือนิรนาม" },
    { key:"address",     label:"ที่อยู่ผู้ร้อง" },
    { key:"contact",     label:"เบอร์โทร / อีเมลผู้ร้อง" },
  ];
  const aiApply = (patch) => {
    const { channelItem, ...rest } = patch;
    const typeChanging = rest.channelType && rest.channelType !== d.channelType;
    if (channelItem !== undefined) {
      if (typeChanging) aiItemRef.current = channelItem;
      else if (channelItems.some(i=>i.name===channelItem)) rest.channelItem = channelItem;
    }
    setD(s => ({ ...s, ...rest }));
  };

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true); setUploadErr("");
    for (const file of files) {
      try {
        const res = await api.uploadTmpFile(file);
        const prev = /^image\//.test(file.type) ? URL.createObjectURL(file) : null;
        setD(s=>({...s, files:[...s.files, {n:res.orig, s:res.size, tmp:res.tmp, prev}]}));
      } catch(err) { setUploadErr(err.message); }
    }
    setUploading(false);
    e.target.value = '';
  };

  const saveNewType = async () => {
    const name = newTypeName.trim();
    if (!name) return;
    setSavingType(true);
    try {
      await api.addChannelType(name);
      const updated = await api.getChannelTypes();
      setChannelTypes(updated.filter(r=>r.name!=='อื่น ๆ'));
      set("channelType", name); setNewTypeName("");
    } catch(e) { setSaveErr(e.message); }
    finally { setSavingType(false); }
  };

  const saveNewItem = async () => {
    const name = newItemName.trim();
    if (!name || !d.channelType || d.channelType==='__other__') return;
    setSavingItem(true);
    try {
      await api.addChannelItem(name, d.channelType);
      const updated = await api.getChannelItems(d.channelType);
      setChannelItems(updated.filter(r=>r.name!=='อื่น ๆ'));
      set("channelItem", name); setNewItemName("");
    } catch(e) { setSaveErr(e.message); }
    finally { setSavingItem(false); }
  };

  const typeIsOther = d.channelType === '__other__';
  const itemIsOther = d.channelItem === '__other__';
  const channelTypeFinal = typeIsOther ? newTypeName.trim() : d.channelType;
  const channelItemFinal = itemIsOther ? newItemName.trim() : d.channelItem;
  const channelFull = channelTypeFinal && channelItemFinal
    ? channelTypeFinal + ' — ' + channelItemFinal
    : channelTypeFinal;
  const slaInfo = slaSummary(sla, slaVals);
  const valid = d.subject.trim() && d.group && channelTypeFinal && !slaInfo.bad;

  if (circDone) return (
    <div className="fade-in" style={{maxWidth:560,margin:"40px auto",textAlign:"center"}}>
      <div style={{width:76,height:76,borderRadius:"50%",background:"var(--ok-bg)",display:"grid",placeItems:"center",margin:"0 auto 18px"}}><Icon name="send" style={{width:34,height:34,color:"var(--ok)"}}/></div>
      <h1 style={{fontSize:24}}>เวียนหนังสือเรียบร้อย</h1>
      <p className="muted" style={{marginTop:8}}>แจ้งเตือนผู้ใช้ {circDone.notified} คนแล้ว · ทุกคนเปิดอ่านได้ที่เมนู "หนังสือเวียน"</p>
      <div className="row" style={{justifyContent:"center",marginTop:22}}>
        <button className="btn btn-outline" onClick={()=>{ setCircDone(null); setStep(0); setD(s=>({...s, subject:"", detail:"", files:[], origNo:""})); }}>เวียนหนังสือฉบับใหม่</button>
        <button className="btn btn-primary" onClick={back}>กลับแดชบอร์ด</button>
      </div>
    </div>
  );

  if (done) return (
    <div className="fade-in" style={{maxWidth:560,margin:"40px auto",textAlign:"center"}}>
      <div style={{width:76,height:76,borderRadius:"50%",background:"var(--ok-bg)",display:"grid",placeItems:"center",margin:"0 auto 18px"}}><Icon name="checkCircle" style={{width:38,height:38,color:"var(--ok)"}}/></div>
      <h1 style={{fontSize:24}}>นำเข้าเรื่องเรียบร้อย</h1>
      {createdId && <div style={{marginTop:8,fontFamily:'monospace',fontWeight:700,fontSize:18,color:'var(--maroon)',letterSpacing:'.04em'}}>{createdId}</div>}
      <p className="muted" style={{marginTop:8}}>ระบบลงทะเบียนและแปลงเป็นสำนวนแล้ว พร้อมเสนอ ผอ.กลุ่มนิติการเพื่อมอบหมาย</p>
      <div className="row" style={{justifyContent:"center",marginTop:22}}>
        <button className="btn btn-outline" onClick={()=>{ setDone(false); setStep(0); setCreatedId('');
          setD(s=>({...s, subject:"", detail:"", files:[], origNo:"", complainant:"", address:"", contact:"", agency:""}));
          api.getNextCaseId().then(r=>setNextId(r.next_case_id||'')).catch(()=>{}); }}>นำเข้าเรื่องใหม่</button>
        <button className="btn btn-primary" onClick={back}>กลับแดชบอร์ด</button>
      </div>
    </div>
  );

  const STEPS = [
    { k:"source",  l:"ข้อมูลหนังสือ",   ic:"inbox",     sub:"แนบไฟล์ เลขหนังสือเดิม ต้นทาง" },
    { k:"content", l:"รายละเอียดเรื่อง", ic:"file",  sub:"หัวข้อ กลุ่มงาน เนื้อหา" },
    { k:"person",  l:"ผู้ร้อง & บันทึก", ic:"user",      sub:"ต้นเรื่อง (ถ้ามี) แล้วบันทึก" },
  ];
  // ขั้นที่กรอกครบแล้ว (ใช้กำหนดว่ากดไปขั้นถัดไป / คลิกหัวขั้นได้หรือไม่)
  const stepOk = [!!channelTypeFinal && !slaInfo.bad, !!(d.subject.trim() && d.group && !slaInfo.bad), true];
  const canGo = (i) => stepOk.slice(0, i).every(Boolean);
  const stepMsg = [!channelTypeFinal ? "กรุณาเลือกประเภทหน่วยงาน" : "จำนวนวัน SLA ไม่ถูกต้อง", slaInfo.bad && d.subject.trim() && d.group ? "จำนวนวัน SLA ไม่ถูกต้อง" : "กรุณาระบุหัวข้อเรื่องและกลุ่มงาน", ""][step];
  const last = STEPS.length - 1;

  return (
    <div className="fade-in" style={{maxWidth:880}}>
      <button className="btn btn-ghost btn-sm" onClick={back} style={{marginBottom:12}}><Icon name="chevL" style={{width:16,height:16}}/> กลับ</button>
      <PageHead title="นำเข้าเรื่องจากเอกสาร" sub="ลงทะเบียนหนังสือราชการและเรื่องที่รับมาจากหน่วยงานภายนอกเข้าสู่ระบบ"/>

      {/* ── แถบขั้นตอน ── */}
      <div className="card" style={{padding:"14px 18px",marginBottom:16,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        {STEPS.map((s, i) => {
          const active = i === step, passed = i < step && stepOk[i], reach = canGo(i);
          return (
            <React.Fragment key={s.k}>
              {i > 0 && <div style={{flex:"1 1 16px",minWidth:16,height:2,background: i <= step ? "var(--maroon)" : "var(--line)",borderRadius:2}}/>}
              <button type="button" disabled={!reach} onClick={()=>reach && setStep(i)}
                className="vcenter" style={{gap:10,background:"none",border:"none",padding:"4px 2px",cursor:reach?"pointer":"not-allowed",color:"inherit",textAlign:"left",opacity:reach?1:.5}}>
                <span style={{width:30,height:30,borderRadius:"50%",display:"grid",placeItems:"center",flexShrink:0,fontWeight:700,fontSize:13,
                  background: active ? "var(--maroon)" : passed ? "var(--ok-bg)" : "var(--surface-2)",
                  color: active ? "#fff" : passed ? "var(--ok)" : "var(--ink-3)",
                  border: active ? "none" : "1px solid var(--line)"}}>
                  {passed ? <Icon name="check" style={{width:15,height:15}}/> : i + 1}
                </span>
                <span style={{lineHeight:1.25}}>
                  <span style={{display:"block",fontWeight:active?700:600,fontSize:13.5}}>{s.l}</span>
                  <span className="faint tiny" style={{display:"block"}}>{s.sub}</span>
                </span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <div className="card card-pad fade-in" key={step} style={{display:"grid",gap:16}}>
        <div className="vcenter between" style={{gap:10,flexWrap:"wrap"}}>
          <h3 style={{fontSize:16}} className="vcenter"><Icon name={STEPS[step].ic} style={{width:18,height:18,color:"var(--maroon)",marginRight:8}}/>ขั้นที่ {step + 1} · {STEPS[step].l}</h3>
          <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}>
            <AiAssistButton id="import_document" title="นำเข้าเรื่องจากเอกสาร (ลงทะเบียนหนังสือ / เวียนหนังสือ)" fields={aiFields} values={{...d, files:undefined}} apply={aiApply}
              inputHint="วางข้อความจากหนังสือราชการ (เช่น คัดลอกจาก PDF) หรือพูดสรุปเนื้อหา — AI จะเสนอหัวข้อ กลุ่มงาน ความเร่งด่วน ชั้นความลับ และรายละเอียด"
              context={d.files.length ? "ไฟล์แนบ: " + d.files.map(f=>f.n).join(", ") : ""}
              files={d.files.map(f => ({ tmp: f.tmp, name: f.n }))}/>
            {nextId && <span className="badge" title="รหัสเรื่องที่จะได้รับเมื่อลงทะเบียน"><Icon name="hash" style={{width:12,height:12}}/> <span style={{fontFamily:"monospace",fontWeight:700,letterSpacing:".04em"}}>{nextId}</span></span>}
          </div>
        </div>

        {/* ── ขั้น 1: ข้อมูลหนังสือ ── */}
        {step === 0 && <>
          {/* ── เอกสารแนบ (แนบตั้งแต่ขั้นแรก ให้ AI อ่านวิเคราะห์ได้) ── */}
          <input type="file" ref={fileRef} style={{display:"none"}} multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.docx,.xlsx,image/*" onChange={handleFiles}/>
          <div className="dropzone" onClick={()=>fileRef.current.click()} style={{cursor:"pointer"}}>
            <Icon name="paperclip" style={{width:22,height:22,color:"var(--maroon)",margin:"0 auto 6px"}}/>
            <div style={{fontWeight:600,fontSize:14}}>{uploading ? "กำลังอัปโหลด…" : "คลิกเพื่อแนบไฟล์หนังสือ / รูปภาพเอกสาร"}</div>
            <div className="tiny muted" style={{marginTop:4}}>PDF, รูปภาพ (JPG, PNG, GIF, WEBP), DOCX, XLSX — ไม่เกิน {maxUploadLabel()} ต่อไฟล์ · แนบแล้วกด "AI ช่วยกรอก" ให้ AI อ่านไฟล์และเสนอข้อมูลได้</div>
          </div>
          {uploadErr && <div className="notice notice-warn" style={{margin:0}}><Icon name="alert"/><div>{uploadErr}</div></div>}
          {d.files.map((f,i)=>(
            <div key={i} className="file-row" style={{marginTop:0}}>
              {f.prev ? <img src={f.prev} alt="" style={{width:40,height:40,objectFit:"cover",borderRadius:6,border:"1px solid var(--line)"}}/> : <Icon name="file" style={{width:17,height:17,color:"var(--maroon)"}}/>}
              <span style={{fontWeight:500,flex:1}}>{f.n}</span>
              <span className="fmeta">{f.s}</span>
              <button className="btn btn-ghost btn-sm" style={{padding:"2px 6px"}} onClick={()=>setD(s=>({...s,files:s.files.filter((_,j)=>j!==i)}))}>✕</button>
            </div>
          ))}
        </>}
        {step === 0 && <>
          <div className="field"><label>เลขหนังสือเดิม <span className="faint" style={{fontWeight:400}}>(ไม่บังคับ)</span></label>
            <input className="input" value={d.origNo} onChange={e=>set("origNo",e.target.value)} placeholder="เช่น ศธ 0601/1234 — เลขทะเบียนเดิมของเอกสาร" maxLength={100}/>
            <span className="hint">ใช้สืบค้นเรื่องย้อนหลังได้จากเลขที่ปรากฏบนเอกสารต้นทาง</span></div>

          <div className="form-grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
            <div className="field"><label className="vcenter between">
                <span>ประเภทหน่วยงาน <span className="req">*</span></span>
                <button type="button" className="btn btn-ghost btn-sm" style={{padding:"2px 8px",fontWeight:400}} onClick={()=>setShowChannelMgr(true)}>
                  <Icon name="edit" style={{width:13,height:13}}/> จัดการรายชื่อ
                </button>
              </label>
              <select className="select" value={d.channelType} onChange={e=>{ set("channelType",e.target.value); setNewTypeName(""); }}>
                <option value="">— เลือกประเภท —</option>
                {channelTypes.map(t=><option key={t.id} value={t.name}>{t.name}</option>)}
                <option value="__other__">อื่น ๆ (ระบุเพิ่ม)</option>
              </select>
              {typeIsOther && (
                <div className="row" style={{marginTop:6,gap:6}}>
                  <input className="input" style={{flex:1}} placeholder="ชื่อประเภทใหม่" value={newTypeName} onChange={e=>setNewTypeName(e.target.value)}
                    onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); saveNewType(); } }}/>
                  <button className="btn btn-primary btn-sm" disabled={!newTypeName.trim()||savingType} onClick={saveNewType}>{savingType?"…":"บันทึก"}</button>
                </div>
              )}
            </div>

            <div className="field"><label>หน่วยงานที่ส่งเรื่อง</label>
              <select className="select" value={d.channelItem} onChange={e=>{ set("channelItem",e.target.value); setNewItemName(""); }}
                disabled={!d.channelType || typeIsOther}>
                <option value="">{!d.channelType||typeIsOther ? "— เลือกประเภทก่อน —" : "— เลือก —"}</option>
                {channelItems.map(i=><option key={i.id} value={i.name}>{i.name}</option>)}
                {!typeIsOther && d.channelType && <option value="__other__">อื่น ๆ (ระบุเพิ่ม)</option>}
              </select>
              {itemIsOther && !typeIsOther && (
                <div className="row" style={{marginTop:6,gap:6}}>
                  <input className="input" style={{flex:1}} placeholder="ชื่อหน่วยงานใหม่" value={newItemName} onChange={e=>setNewItemName(e.target.value)}
                    onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); saveNewItem(); } }}/>
                  <button className="btn btn-primary btn-sm" disabled={!newItemName.trim()||savingItem} onClick={saveNewItem}>{savingItem?"…":"บันทึก"}</button>
                </div>
              )}
            </div>
          </div>

          <div className="form-grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
            <div className="field"><label>ระดับความเร่งด่วน</label>
              <div className="seg" style={{flexWrap:"wrap"}}>
                {["ปกติ","ด่วน","ด่วนมาก","ด่วนที่สุด"].map(p=><button key={p} className={d.priority===p?"active":""} onClick={()=>set("priority",p)}>{p}</button>)}
              </div></div>
            <div className="field"><label>ชั้นความลับ</label>
              <select className="select" value={d.cls} onChange={e=>set("cls",e.target.value)}>
                {Object.entries(CLASS).map(([k,v])=><option key={k} value={k}>{v.l}</option>)}
              </select></div>
          </div>
          <ImportSlaPanel group={d.group} groups={groups} setGroup={g=>set("group",g)} sla={sla} vals={slaVals} setVals={setSlaVals}/>
        </>}

        {/* ── ขั้น 2: รายละเอียดเรื่อง ── */}
        {step === 1 && <>
          <div className="field"><label>หัวข้อเรื่อง <span className="req">*</span></label>
            <input className="input" value={d.subject} onChange={e=>set("subject",e.target.value)} placeholder="สรุปเรื่องจากเอกสาร" autoFocus/></div>
          <div className="form-grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
            <div className="field"><label>กลุ่มงาน <span className="req">*</span></label>
              <select className="select" value={d.group} onChange={e=>set("group",e.target.value)}>
                <option value="">— เลือกกลุ่มงาน —</option>
                {groups.map(g=><option key={g.id} value={g.name}>{g.name}</option>)}
              </select></div>
            <div className="field"><label>หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง</label>
              <input className="input" value={d.agency} onChange={e=>set("agency",e.target.value)} placeholder="เช่น วิทยาลัยเทคนิค..."/></div>
          </div>
          <div className="field"><label>รายละเอียด</label>
            <textarea className="textarea" rows={6} value={d.detail} onChange={e=>set("detail",e.target.value)} placeholder="เนื้อหาโดยสรุปจากเอกสาร"/></div>
        </>}

        {/* ── ขั้น 3: ผู้ร้อง & บันทึก ── */}
        {step === 2 && <>
          <div className="field"><label>ชื่อผู้ร้อง/ต้นเรื่อง <span className="faint" style={{fontWeight:400}}>(ถ้ามี)</span></label>
            <input className="input" value={d.complainant} onChange={e=>set("complainant",e.target.value)} placeholder="ระบุ หรือเว้นว่างหากนิรนาม"/></div>
          <div className="form-grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
            <div className="field"><label>ที่อยู่</label>
              <textarea className="textarea" rows={2} value={d.address} onChange={e=>set("address",e.target.value)} placeholder="บ้านเลขที่ / ถนน / ตำบล / อำเภอ / จังหวัด"/></div>
            <div className="field"><label>เบอร์โทร / อีเมล</label>
              <input className="input" value={d.contact} onChange={e=>set("contact",e.target.value)} placeholder="0812345678 / email@example.com"/></div>
          </div>
          <div className="notice notice-info" style={{margin:0}}><Icon name="info"/><div className="sm">
            <b>ลงทะเบียน & แปลงเป็นสำนวน</b> — ระบบออกเลขรับเรื่อง แปลงเป็นสำนวน และเริ่มนับ SLA ·
            <b> เวียนหนังสือ</b> — แจ้งเตือนผู้ใช้ทุกคนและเก็บไว้ในเมนู "หนังสือเวียน" (ไม่ออกเลขสำนวน) — ทั้งสองแบบมีหน้าสรุปให้ตรวจสอบก่อนยืนยัน
          </div></div>
        </>}

        {saveErr && <div className="notice notice-warn" style={{margin:0}}><Icon name="alert"/><div>{saveErr}</div></div>}

        {/* ── ปุ่มนำทาง ── */}
        <div className="vcenter between" style={{gap:10,flexWrap:"wrap",borderTop:"1px solid var(--line)",paddingTop:14}}>
          <button className="btn btn-outline" disabled={step === 0} onClick={()=>setStep(s => s - 1)}>
            <Icon name="chevL" style={{width:15,height:15}}/> ย้อนกลับ</button>
          {step < last ? (
            <div className="vcenter" style={{gap:10}}>
              {!stepOk[step] && <span className="faint sm">{stepMsg}</span>}
              <button className="btn btn-primary" disabled={!stepOk[step]} onClick={()=>setStep(s => s + 1)}>
                ถัดไป <Icon name="chevR" style={{width:15,height:15}}/></button>
            </div>
          ) : (
            <div className="vcenter" style={{gap:10,flexWrap:"wrap"}}>
              <button className="btn btn-outline" disabled={!d.subject.trim()||saving} onClick={()=>{ setSaveErr(""); setShowConfirm('circular'); }}
                title="แจ้งเตือนผู้ใช้ทุกคน และให้ทุกคนเปิดอ่านได้ — ไม่สร้างสำนวน">
                <Icon name="send" style={{width:16,height:16}}/> เวียนหนังสือ (แจ้งทุกคน)</button>
              <button className="btn btn-primary" disabled={!valid||saving} onClick={()=>{ setSaveErr(""); setShowConfirm('case'); }}>
                <Icon name="hash" style={{width:16,height:16}}/> ลงทะเบียน & แปลงเป็นสำนวน</button>
            </div>
          )}
        </div>
      </div>
      {showConfirm && (() => {
        const isCirc = showConfirm === 'circular';
        const rows = isCirc ? [
          ['เลขหนังสือเดิม', d.origNo.trim() || '—'],
          ['หัวข้อเรื่อง', <b>{d.subject}</b>],
          ['ประเภทหน่วยงาน', channelTypeFinal || '—'],
          ['หน่วยงานที่ส่งเรื่อง', channelItemFinal || '—'],
          ['หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง', d.agency || '—'],
          ['ระดับความเร่งด่วน', d.priority],
          ['ผู้รับ', <b>ผู้ใช้ทุกคนในระบบ</b>],
        ] : [
          ['รหัสเรื่องที่จะได้รับ', nextId ? <b style={{fontFamily:'monospace',letterSpacing:'.04em'}}>{nextId}</b> : <span className="faint">ออกเลขอัตโนมัติ</span>],
          ['เลขหนังสือเดิม', d.origNo.trim() || '—'],
          ['หัวข้อเรื่อง', <b>{d.subject}</b>],
          ['กลุ่มงาน', d.group],
          ['ประเภทหน่วยงาน', channelTypeFinal],
          ['หน่วยงานที่ส่งเรื่อง', channelItemFinal || '—'],
          ['หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง', d.agency || '—'],
          ['ระดับความเร่งด่วน', d.priority],
          ['SLA รวม', slaInfo.steps.length
            ? <span><b className="tnum">{slaInfo.total} วัน</b> <span className="faint sm">· ครบกำหนดประมาณ {thDate(slaInfo.dueIso)}</span>
                {slaInfo.changed && <span className="badge badge-maroon" style={{marginLeft:6,fontSize:11}}>ปรับเฉพาะเรื่อง (ค่าระบบ {slaInfo.totalDef} วัน)</span>}</span>
            : '—'],
          ['ชั้นความลับ', (CLASS[d.cls] && CLASS[d.cls].l) || d.cls],
          ['ผู้ร้อง/ต้นเรื่อง', d.complainant || <span className="faint">ไม่ระบุ (นิรนาม)</span>],
          ['ที่อยู่ / ติดต่อ', [d.address, d.contact].filter(Boolean).join(' · ') || '—'],
        ];
        return (
          <div className="overlay">
            <div className="modal" style={{maxWidth:640}}>
              <div className="modal-h">
                <div className="vcenter" style={{gap:8}}><Icon name="checkCircle" style={{width:20,height:20,color:'var(--maroon)'}}/>
                  <h3 style={{fontSize:17}}>{isCirc ? 'ตรวจสอบก่อนเวียนหนังสือ' : 'ตรวจสอบก่อนนำเข้าระบบ'}</h3></div>
                <button className="icon-btn" disabled={saving} onClick={()=>setShowConfirm(false)}><Icon name="x"/></button>
              </div>
              <div className="modal-b" style={{display:'flex',flexDirection:'column',gap:14}}>
                {isCirc
                  ? <div className="notice notice-warn"><Icon name="send"/><div>เมื่อยืนยัน ระบบจะส่งแจ้งเตือนถึง<b>ผู้ใช้ทุกคน</b> และทุกคนเปิดอ่านหนังสือและไฟล์แนบได้ — กรุณาตรวจสอบว่าไม่มีข้อมูลลับ</div></div>
                  : <div className="notice notice-info"><Icon name="info"/><div>เมื่อยืนยัน ระบบจะออกเลขรับเรื่อง แปลงเป็นสำนวน และเริ่มนับ SLA ทันที</div></div>}
                <table className="table" style={{fontSize:14}}>
                  <tbody>
                    {rows.map(([k,v]) => (
                      <tr key={k}><td className="muted" style={{width:'38%',verticalAlign:'top'}}>{k}</td><td style={{wordBreak:'break-word'}}>{v}</td></tr>
                    ))}
                    <tr><td className="muted" style={{verticalAlign:'top'}}>รายละเอียด</td>
                      <td style={{whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{d.detail ? d.detail : <span className="faint">—</span>}</td></tr>
                    <tr><td className="muted" style={{verticalAlign:'top'}}>ไฟล์แนบ ({d.files.length})</td>
                      <td>{d.files.length ? d.files.map(f => <div key={f.tmp} className="vcenter sm" style={{gap:6}}><Icon name="file" style={{width:14,height:14,flexShrink:0}}/>{f.n} <span className="faint tiny">{f.s}</span></div>) : <span className="faint">ไม่มี</span>}</td></tr>
                  </tbody>
                </table>
                {saveErr && <div className="notice notice-err"><Icon name="alert"/><div>{saveErr}</div></div>}
              </div>
              <div className="modal-f">
                <button className="btn btn-ghost" disabled={saving} onClick={()=>setShowConfirm(false)}>กลับไปแก้ไข</button>
                {isCirc
                  ? <button className="btn btn-primary" disabled={saving} onClick={submitCircular}>
                      <Icon name="send" style={{width:15,height:15}}/> {saving ? 'กำลังเวียน…' : 'ยืนยันเวียนหนังสือ'}
                    </button>
                  : <button className="btn btn-primary" disabled={saving} onClick={submitCase}>
                      <Icon name="hash" style={{width:15,height:15}}/> {saving ? 'กำลังนำเข้า…' : 'ยืนยันนำเข้าระบบ'}
                    </button>}
              </div>
            </div>
          </div>
        );
      })()}
      {showChannelMgr && (
        <ChannelManageModal initialType={d.channelType && d.channelType !== "__other__" ? d.channelType : ""}
          onClose={() => {
            setShowChannelMgr(false);
            api.getChannelTypes().then(rows => {
              const list = rows.filter(r => r.name !== "อื่น ๆ");
              setChannelTypes(list);
              if (d.channelType && d.channelType !== "__other__" && !list.some(t => t.name === d.channelType)) set("channelType", "");
              else if (d.channelType && d.channelType !== "__other__")
                api.getChannelItems(d.channelType).then(r => setChannelItems(r.filter(x => x.name !== "อื่น ๆ"))).catch(() => {});
            }).catch(() => {});
          }}/>
      )}
    </div>
  );
}

Object.assign(window, { ExternalSignQueue, SignRecordModal, BossReportQueue, BossDecisionModal, AttachFilesField, PageHead, StatCard, MyCaseHistoryPage, OfficerDashboard, HeadSecretaryDashboard, CaseListPage, CaseDetail, AssignModal, ImportDocument, AssignProposalsPage, ChannelManagePage });
