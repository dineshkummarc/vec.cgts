/* ============================================================
   public.jsx — For the Public: Home, Forms, Track Status
   ============================================================ */

function ThemeToggle({ theme, setTheme }) {
  const opts = [["light","sun"],["dark","moon"],["system","monitor"]];
  return (
    <div className="seg" role="group" aria-label="Display mode">
      {opts.map(([v,ic]) => (
        <button key={v} className={theme===v?"active":""} onClick={()=>setTheme(v)} title={{light:"สว่าง",dark:"มืด",system:"ตามระบบ"}[v]}>
          <Icon name={ic} style={{width:15,height:15}} />
        </button>
      ))}
    </div>
  );
}

function PubHeader({ go, active, theme, setTheme }) {
  return (
    <header className="pub-header">
      <div className="container inner">
        <div className="pub-logo" style={{cursor:"pointer"}} onClick={()=>go("home")}>
          <img src="assets/ovec-logo.svg" alt="ตราOffice of the Vocational Education Commission" />
          <div>
            <div className="t1">Legal Affairs Management System</div>
            <div className="t2">Office of the Vocational Education Commission · Legal Affairs Group</div>
          </div>
        </div>
        <nav className="pub-nav">
          <a className={active==="home"?"":""} onClick={()=>go("home")}>Home</a>
          <a onClick={()=>go("track")}>Track status</a>
          <ThemeToggle theme={theme} setTheme={setTheme} />
          <button className="btn btn-primary btn-sm" onClick={()=>go("form")} style={{marginLeft:6}}>
            <Icon name="filePlus" style={{width:16,height:16}}/> ยื่นsubject
          </button>
          <button className="btn btn-outline btn-sm" onClick={()=>go("login")}>
            <Icon name="lock" style={{width:15,height:15}}/> เจ้าหน้าที่
          </button>
        </nav>
      </div>
    </header>
  );
}

function PubFooter() {
  return (
    <footer className="footer">
      <div className="container between" style={{alignItems:"flex-start",flexWrap:"wrap",gap:24}}>
        <div className="pub-logo">
          <img src="assets/ovec-logo.svg" style={{width:42,height:42}} alt=""/>
          <div>
            <div className="t1" style={{fontSize:14}}>Office of the Vocational Education Commission</div>
            <div className="t2">Ratchadamnoen Nok Road, Dusit District, Bangkok 10300</div>
          </div>
        </div>
        <div style={{maxWidth:420}}>
          <div style={{fontWeight:600,color:"var(--ink)",marginBottom:6}}>Personal Data Protection (PDPA)</div>
          Data is collected only to the extent necessary for processing complaints and grievances. Complainants may choose to remain anonymous. All data is encrypted and accessible only to authorized personnel responsible for handling such matters.
        </div>
      </div>
      <div className="container" style={{marginTop:24,paddingTop:18,borderTop:"1px solid var(--line)",fontSize:12.5}} >
        © {new Date().getFullYear() + 543} Office of the Vocational Education Commission · Legal Affairs Management System
      </div>
    </footer>
  );
}

/* ---------------- สถิติสาธารณะ ---------------- */
function PublicStats() {
  const [stats, setStats] = React.useState(null);
  const [err,   setErr]   = React.useState(false);

  React.useEffect(() => {
    api.getPublicStats()
      .then(setStats)
      .catch(() => setErr(true));
  }, []);

  if (err || !stats) return null;

  const discipline = stats.by_track?.discipline ?? 0;
  const legal      = stats.by_track?.legal ?? 0;
  const trackTotal = discipline + legal || 1;
  const discPct    = Math.round(discipline / trackTotal * 100);
  const legalPct   = 100 - discPct;

  const closedPct  = stats.total > 0 ? Math.round(stats.closed / stats.total * 100) : 0;

  const KV = ({ icon, value, label, sub, color }) => (
    <div className="card card-pad" style={{textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:6}}>
      <div style={{width:40,height:40,borderRadius:'50%',background:`color-mix(in srgb,${color||'var(--maroon)'} 12%,transparent)`,
        display:'grid',placeItems:'center',marginBottom:4}}>
        <Icon name={icon} style={{width:20,height:20,color:color||'var(--maroon)'}}/>
      </div>
      <div style={{fontSize:32,fontWeight:700,lineHeight:1,color:color||'var(--maroon)'}}>{value}</div>
      <div style={{fontSize:14,fontWeight:600,color:'var(--ink)'}}>{label}</div>
      {sub && <div style={{fontSize:12,color:'var(--ink-3)'}}>{sub}</div>}
    </div>
  );

  return (
    <div>
      <div style={{textAlign:'center',marginBottom:34}}>
        <span className="badge badge-maroon">Transparency</span>
        <h2 style={{fontSize:26,marginTop:14}}>Operational Statistics</h2>
        <p className="muted" style={{marginTop:8}}>Summary Information on {stats.updated_at} O'Clock · No personal information</p>
      </div>

      {/* ตัวเลขหลัก */}
      <div className="grid" style={{gridTemplateColumns:'repeat(4,1fr)',gap:16}}>
        <KV icon="inbox"       value={stats.total.toLocaleString()}      label="subjectทั้งหมด"       sub={`ปีนี้ ${stats.this_year} subject`} />
        <KV icon="checkCircle" value={stats.closed.toLocaleString()}     label="ดำเนินการแล้วเสร็จ"  sub={`${closedPct}% ของทั้งหมด`} color="var(--ok)" />
        <KV icon="clock"       value={stats.active.toLocaleString()}     label="อยู่ระหว่างดำเนินการ" sub={`ค้างพิจารณา`} color="var(--info)" />
        <KV icon="trend"       value={`${stats.on_time_pct}%`}           label="ทันกรอบเวลา SLA"      sub="ใน active cases" color={stats.on_time_pct>=80?'var(--ok)':stats.on_time_pct>=60?'var(--warn)':'var(--danger)'} />
      </div>

      {/* แถบสัดส่วนสายงาน + ช่องทาง */}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginTop:16}}>

        {/* สายงาน — donut */}
        <div className="card card-pad" style={{display:'flex',flexDirection:'column'}}>
          <div className="vcenter" style={{gap:8,marginBottom:12}}>
            <Icon name="layers" style={{width:17,height:17,color:'var(--maroon)'}}/>
            <span style={{fontWeight:600,fontSize:14}}>สัดส่วนตามสายงาน</span>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:24,flex:1}}>
            {/* donut SVG */}
            {(() => {
              const r = 54, cx = 70, cy = 70, stroke = 20;
              const circ = 2 * Math.PI * r;
              const discDash = circ * discPct / 100;
              const legalDash = circ * legalPct / 100;
              // discipline arc starts at top (rotate -90deg)
              // legal arc follows immediately after discipline
              const legalOffset = circ - discDash;
              return (
                <svg width={140} height={140} viewBox="0 0 140 140" style={{flexShrink:0}}>
                  {/* track: discipline */}
                  <circle cx={cx} cy={cy} r={r} fill="none"
                    stroke="var(--maroon)" strokeWidth={stroke}
                    strokeDasharray={`${discDash} ${circ - discDash}`}
                    strokeDashoffset={circ / 4}
                    strokeLinecap="butt"/>
                  {/* track: legal */}
                  <circle cx={cx} cy={cy} r={r} fill="none"
                    stroke="var(--info)" strokeWidth={stroke}
                    strokeDasharray={`${legalDash} ${circ - legalDash}`}
                    strokeDashoffset={circ / 4 - discDash}
                    strokeLinecap="butt"/>
                  {/* center text */}
                  <text x={cx} y={cy - 6} textAnchor="middle" fontSize="20" fontWeight="700"
                    fill="var(--maroon)">{discPct}%</text>
                  <text x={cx} y={cy + 14} textAnchor="middle" fontSize="10"
                    fill="var(--ink-3)">สายวินัย</text>
                </svg>
              );
            })()}
            {/* legend */}
            <div style={{display:'flex',flexDirection:'column',gap:12}}>
              <div>
                <div className="vcenter" style={{gap:6,marginBottom:2}}>
                  <div style={{width:12,height:12,borderRadius:3,background:'var(--maroon)',flexShrink:0}}/>
                  <span style={{fontSize:13}}>สายวินัย</span>
                </div>
                <div style={{fontWeight:700,fontSize:18,color:'var(--maroon)',marginLeft:18}}>{discipline} <span style={{fontSize:12,fontWeight:400,color:'var(--ink-3)'}}>subject ({discPct}%)</span></div>
              </div>
              <div>
                <div className="vcenter" style={{gap:6,marginBottom:2}}>
                  <div style={{width:12,height:12,borderRadius:3,background:'var(--info)',flexShrink:0}}/>
                  <span style={{fontSize:13}}>สายกฎหมาย</span>
                </div>
                <div style={{fontWeight:700,fontSize:18,color:'var(--info)',marginLeft:18}}>{legal} <span style={{fontSize:12,fontWeight:400,color:'var(--ink-3)'}}>subject ({legalPct}%)</span></div>
              </div>
            </div>
          </div>
        </div>

        {/* ช่องทางยื่น */}
        <div className="card card-pad">
          <div className="vcenter" style={{gap:8,marginBottom:14}}>
            <Icon name="send" style={{width:17,height:17,color:'var(--maroon)'}}/>
            <span style={{fontWeight:600,fontSize:14}}>ช่องทางที่ใช้ยื่นsubject</span>
          </div>
          {stats.channels.length === 0
            ? <p className="muted sm">ยังไม่มีข้อมูล</p>
            : stats.channels.map((ch, i) => {
                const max = stats.channels[0].count || 1;
                const pct = Math.round(ch.count / max * 100);
                return (
                  <div key={i} style={{marginBottom:9}}>
                    <div className="between" style={{fontSize:13,marginBottom:3}}>
                      <span>{ch.name}</span>
                      <span style={{fontWeight:600,color:'var(--maroon)'}}>{ch.count}</span>
                    </div>
                    <div style={{height:6,borderRadius:4,background:'var(--surface-2)',overflow:'hidden'}}>
                      <div style={{height:'100%',width:pct+'%',background:'var(--maroon)',opacity:.7,borderRadius:4,transition:'width .4s'}}/>
                    </div>
                  </div>
                );
              })
          }
        </div>

      </div>
    </div>
  );
}

/* ---------------- Home ---------------- */
function PublicHome({ go }) {
  const features = [
    { ic:"shieldCheck", t:"ยื่นได้อย่างมั่นใจ", d:"เลือกยืนยันตัวตนด้วยบัญชี Google เพื่อความน่าเชื่อถือ หรือยื่นแบบไม่ประสงค์ออกนามก็ได้" },
    { ic:"lock", t:"ปลอดภัยตามมาตรฐาน", d:"ข้อมูลและไฟล์แนบถูกเข้ารหัส ป้องกันสแปม และเข้าถึงได้เฉพาะเจ้าหน้าที่ผู้รับผิดชอบ" },
    { ic:"search", t:"ติดตามได้ทุกขั้นตอน", d:"รับTracking Code (Ticket) ทันทีหลังยื่นsubject ตรวจสอบสถานะการดำเนินงานได้ตลอดเวลา" },
  ];
  const process = [
    { t:"ยื่นsubject", d:"กรอกแบบฟอร์มและแนบหลักฐาน ยืนยันความยินยอม PDPA" },
    { t:"รับsubject & คัดกรอง", d:"Legal Affairs Groupตรวจสอบและลงทะเบียนเลขรับsubject" },
    { t:"แปลงเป็นสำนวน", d:"มอบหมายนิติกรเจ้าของsubjectตามสายงานวินัย/กฎหมาย" },
    { t:"พิจารณา & แจ้งผล", d:"ดำเนินการตามระเบียบ ติดตามกำหนดเวลา และแจ้งผลกลับ" },
  ];
  return (
    <div className="fade-in">
      {/* hero */}
      <section className="hero">
        <img className="crest" src="assets/ovec-logo.svg" alt=""/>
        <div className="container hero-in">
          <span className="eyebrow"><Icon name="shield" style={{width:15,height:15}}/> Official government channels</span>
          <h1>Submitting complaints and grievances<br/>to Office of the Vocational Education Commission</h1>
          <p>A centralized channel for the public and personnel to submit complaints, grievances, or tips—ensuring transparency, accountability, and legal protection for the identity of the person filing the report.</p>
          <div className="hero-cta">
            <button className="btn btn-primary btn-lg" onClick={()=>go("form")}>
              <Icon name="filePlus"/> Submit a complaint or grievance
            </button>
            <button className="btn btn-outline btn-lg" onClick={()=>go("track")}>
              <Icon name="search"/> Track statusด้วยรหัส
            </button>
          </div>
        </div>
      </section>

      <div className="container" style={{padding:"48px 28px"}}>
        {/* สถิติสาธารณะ — อยู่ใต้ hero บนสุด */}
        <PublicStats/>

        {/* features */}
        <div className="feat" style={{marginTop:48}}>
          {features.map((f,i)=>(
            <div key={i} className="card card-pad">
              <div className="fi"><Icon name={f.ic}/></div>
              <h3 style={{fontSize:17}}>{f.t}</h3>
              <p className="muted sm">{f.d}</p>
            </div>
          ))}
        </div>

        {/* process */}
        <div style={{marginTop:56}}>
          <div style={{textAlign:"center",marginBottom:34}}>
            <span className="badge badge-maroon">ขั้นตอนการดำเนินงาน</span>
            <h2 style={{fontSize:26,marginTop:14}}>subjectของท่านดำเนินไปอย่างไร</h2>
            <p className="muted" style={{marginTop:8}}>ทุกsubjectผ่านกระบวนการที่ได้มาตรฐานของLegal Affairs Group Vocational Education Commission</p>
          </div>
          <div className="grid" style={{gridTemplateColumns:"repeat(4,1fr)"}}>
            {process.map((s,i)=>(
              <div key={i} className="card card-pad" style={{display:"flex",flexDirection:"column",gap:12}}>
                <div className="process-step"><div className="pn">{i+1}</div></div>
                <h3 style={{fontSize:16}}>{s.t}</h3>
                <p className="muted sm">{s.d}</p>
              </div>
            ))}
          </div>
        </div>

        {/* CTA panel */}
        <div className="card" style={{marginTop:48,overflow:"hidden",display:"grid",gridTemplateColumns:"1.4fr 1fr"}}>
          <div className="card-pad" style={{padding:"38px 40px"}}>
            <h2 style={{fontSize:24}}>Is there something you would like to report?</h2>
            <p className="muted" style={{marginTop:10,maxWidth:440}}>It will take only a few minutes. You may choose whether or not to reveal your identity, but please provide a way for us to contact you so we can keep you updated on the progress.</p>
            <div className="row" style={{marginTop:24}}>
              <button className="btn btn-primary btn-lg" onClick={()=>go("form")}><Icon name="filePlus"/> เริ่มยื่นsubject</button>
            </div>
            <div className="vcenter" style={{marginTop:22,gap:18,flexWrap:"wrap"}}>
              <span className="vcenter tiny muted"><Icon name="shieldCheck" style={{width:16,height:16,color:"var(--ok)"}}/> เข้ารหัสปลอดภัย</span>
              <span className="vcenter tiny muted"><Icon name="user" style={{width:16,height:16,color:"var(--info)"}}/> ไม่ระบุตัวตนได้</span>
              <span className="vcenter tiny muted"><Icon name="clock" style={{width:16,height:16,color:"var(--maroon)"}}/> รับรหัสติดตามทันที</span>
            </div>
          </div>
          <div style={{background:"linear-gradient(150deg,var(--maroon-700),var(--maroon))",display:"grid",placeItems:"center",padding:30}}>
            <img src="assets/ovec-logo.svg" style={{width:170,height:170,filter:"drop-shadow(0 8px 24px rgba(0,0,0,.3))"}} alt=""/>
          </div>
        </div>
      </div>
      <PubFooter/>
    </div>
  );
}

/* ---------------- ปุ่มแชร์ลิงก์ตรง ---------------- */
function ShareFormButton() {
  const [copied, setCopied] = React.useState(false);
  const getLink = () => {
    const base = (window.__APP_BASE__ || '').replace(/\/$/, '');
    return window.location.origin + base + '/?view=form';
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(getLink());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback: prompt ให้ copy เอง
      window.prompt('คัดลอกลิงก์นี้:', getLink());
    }
  };
  return (
    <button type="button" onClick={copy}
      className="btn btn-sm"
      title="คัดลอกลิงก์ตรงไปยังหน้ายื่นsubject"
      style={{flexShrink:0,marginTop:4,gap:6,transition:"all .2s",
        border:"1px solid var(--line)",borderRadius:"var(--r-md)",
        background: copied ? "var(--ok-bg)" : "var(--surface)",
        color: copied ? "var(--ok)" : "var(--ink-2)"}}>
      <Icon name={copied ? "checkCircle" : "link"} style={{width:15,height:15,color:copied?"var(--ok)":undefined}}/>
      {copied ? "คัดลอกแล้ว!" : "คัดลอกลิงก์หน้านี้"}
    </button>
  );
}

/* ---------------- แบบฟอร์มยื่นsubject ---------------- */
function ComplaintForm({ go }) {
  const [step, setStep] = useState(0);
  const [data, setData] = useState({
    identity:"", type:"", track:"", cat:"", subject:"", agency:"", detail:"",
    files:[], name:"", position:"", email:"", phone:"", pdpa:false, contactPref:"email",
  });
  const [ticket, setTicket] = useState("");
  const set = (k,v) => setData(d=>({...d,[k]:v}));
  const steps = ["Submission Method & Applicant Information","รายละเอียดsubject","ยินยอม PDPA","ทบทวนและยืนยัน"];

  const canNext = () => {
    if(step===0) return !!(data.identity && data.type &&
      data.email.trim() && (data.identity==="anon" || data.name.trim()));
    if(step===1) return !!(data.subject.trim() && data.detail.trim().length>=10);
    if(step===2) return !!data.pdpa;
    return true;
  };
  const addFiles = (newFiles) => setData(d => ({...d, files:[...d.files, ...newFiles]}));
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState("");
  const submit = async () => {
    setSubmitting(true); setSubmitErr("");
    try {
      const res = await api.createCase({ ...data, tmp_files: data.files });
      setTicket(res.track_token || res.id); setStep(4);
    } catch(e) {
      setSubmitErr(e.message || "เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  };

  if(step===4) return <SubmitSuccess ticket={ticket} data={data} go={go} />;

  return (
    <div className="container fade-in" style={{maxWidth:780,padding:"34px 28px 80px"}}>
      <button className="btn btn-ghost btn-sm" onClick={()=>go("home")} style={{marginBottom:14}}><Icon name="chevL" style={{width:16,height:16}}/> Return Home</button>
      <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
        <div>
          <h1 style={{fontSize:26,margin:0}}>Submit a complaint or grievance</h1>
          <p className="muted" style={{marginTop:6,marginBottom:0}}>Please provide complete information to ensure a prompt review by our staff · It takes about 5 minutes.</p>
        </div>
        <ShareFormButton/>
      </div>
      <div style={{marginBottom:26}}/>

      {/* stepper */}
      <div className="stepper" style={{marginBottom:30}}>
        {steps.map((s,i)=>(
          <React.Fragment key={i}>
            <div className={"step "+(i===step?"active":i<step?"done":"")}>
              <div className="num">{i+1}</div>
              <div className="stt" style={{display:i===step?"block":"none"}}>{s}</div>
            </div>
            {i<steps.length-1 && <div className={"bar "+(i<step?"done":"")}></div>}
          </React.Fragment>
        ))}
      </div>

      <div className="card card-pad" style={{padding:28}}>
        {step===0 && <Step1 data={data} set={set} />}
        {step===1 && <Step2 data={data} set={set} addFiles={addFiles} />}
        {step===2 && <Step3 data={data} set={set} />}
        {step===3 && <Step4 data={data} />}
      </div>

      <div className="between" style={{marginTop:22}}>
        <button className="btn btn-outline" onClick={()=> step===0 ? go("home") : setStep(step-1)}>
          <Icon name="chevL" style={{width:16,height:16}}/> {step===0?"ยกเลิก":"ย้อนกลับ"}
        </button>
        {step<3
          ? <button className="btn btn-primary" disabled={!canNext()} onClick={()=>setStep(step+1)}>ถัดไป <Icon name="chevR" style={{width:16,height:16}}/></button>
          : <button className="btn btn-primary" disabled={!canNext()||submitting} onClick={submit}>
              {submitting ? <LoadingSpinner/> : <><Icon name="send" style={{width:16,height:16}}/> ยืนยันยื่นsubject</>}
            </button>}
        {submitErr && <div className="notice notice-warn" style={{marginTop:10}}><Icon name="alert"/><div>{submitErr}</div></div>}
      </div>
    </div>
  );
}

const filterEmail = v => v.replace(/[^\x21-\x7E]/g, '').replace(/\s/g, '');

function Step1({ data, set }) {
  const types = [
    {v:"complaint", t:"ร้องเรียน", d:"แจ้งsubjectการกระทำที่ไม่ถูกต้อง ทุจริต หรือประพฤติมิชอบ"},
    {v:"grievance", t:"ร้องทุกข์", d:"ขอความเป็นธรรม หรือได้รับความเดือดร้อนจากการปฏิบัติงาน"},
    {v:"tip", t:"แจ้งเบาะแส", d:"ให้ข้อมูล/เบาะแสการกระทำผิด โดยอาจไม่ประสงค์ออกนาม"},
  ];
  return (
    <div className="grid" style={{gap:24}}>
      <div>
        <h3 style={{fontSize:16,marginBottom:4}}>1. Select a submission method</h3>
        <p className="muted sm" style={{marginBottom:14}}>You can identify yourself for credibility or choose to remain anonymous — in both cases, you must provide a contact email address.</p>
        <div className="choices" style={{gridTemplateColumns:"1fr 1fr"}}>
          <div className={"choice "+(data.identity==="named"?"active":"")} onClick={()=>set("identity","named")}>
            <span className="radio"></span>
            <Icon name="shieldCheck" style={{width:20,height:20,flex:"none",marginTop:1,color:"var(--maroon)"}}/>
            <div style={{flex:1,minWidth:0}}><div className="ct">ระบุตัวตน</div><div className="cd">ระบุชื่อ–นามสกุล และอีเมลสำหรับติดto กลับ</div></div>
          </div>
          <div className={"choice "+(data.identity==="anon"?"active":"")} onClick={()=>set("identity","anon")}>
            <span className="radio"></span>
            <Icon name="user" style={{width:20,height:20,flex:"none",marginTop:1,color:"var(--maroon)"}}/>
            <div style={{flex:1,minWidth:0}}><div className="ct">ไม่ประสงค์ออกนาม</div><div className="cd">ไม่เปิดเผยชื่อ ระบุเพียงอีเมลสำหรับติดto กลับ</div></div>
          </div>
        </div>
        {data.identity==="named" &&
          <div className="notice notice-info" style={{marginTop:12}}><Icon name="shieldCheck"/><div>ข้อมูลของท่านจะถูกเก็บเป็นความลับ เปิดเผยเฉพาะเจ้าหน้าที่ผู้รับผิดชอบตามสิทธิ์เท่านั้น</div></div>}
        {data.identity==="anon" &&
          <div className="notice notice-warn" style={{marginTop:12}}><Icon name="info"/><div>การยื่นแบบไม่ประสงค์ออกนามจะถูกตรวจสอบความน่าเชื่อถือเข้มข้นขึ้น และอาจมีการขอข้อมูลเพิ่มเติมผ่านอีเมล</div></div>}
        {data.identity && <div className="grid" style={{gap:14,marginTop:16}}>
          {data.identity==="named" && <>
            <div className="grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
              <div className="field">
                <label>ชื่อ–นามสกุล <span className="req">*</span></label>
                <input className="input" placeholder="ระบุชื่อจริง" value={data.name} onChange={e=>set("name",e.target.value)} />
              </div>
              <div className="field">
                <label>ตำแหน่ง</label>
                <input className="input" placeholder="เช่น ครู / เจ้าหน้าที่ / นักศึกษา" value={data.position||""} onChange={e=>set("position",e.target.value)} />
              </div>
            </div>
            <div className="grid" style={{gridTemplateColumns:"1fr 1fr",gap:14}}>
              <div className="field">
                <label>อีเมลสำหรับติดto กลับ <span className="req">*</span></label>
                <input className="input" type="email" placeholder="you@email.com" value={data.email} onChange={e=>set("email",filterEmail(e.target.value))} />
              </div>
              <div className="field">
                <label>เบอร์โทรศัพท์</label>
                <input className="input" placeholder="08x-xxx-xxxx (ถ้ามี)" value={data.phone} onChange={e=>set("phone",e.target.value)} />
              </div>
            </div>
          </>}
          {data.identity==="anon" &&
            <div className="field">
              <label>อีเมลสำหรับติดto กลับ <span className="req">*</span></label>
              <input className="input" type="email" placeholder="you@email.com" value={data.email} onChange={e=>set("email",filterEmail(e.target.value))} />
              <span className="help">ใช้รับแจ้งสถานะและรับหมายเลขติดตามsubject — จะไม่เปิดเผยto ผู้ถูกร้อง</span>
            </div>}
        </div>}
      </div>

      <hr className="hr"/>

      <div>
        <h3 style={{fontSize:16,marginBottom:14}}>2. Category/Subject</h3>
        <div className="choices">
          {types.map(t=>(
            <div key={t.v} className={"choice "+(data.type===t.v?"active":"")} onClick={()=>set("type",t.v)}>
              <span className="radio"></span>
              <div><div className="ct">{t.t}</div><div className="cd">{t.d}</div></div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

function Step2({ data, set, addFiles }) {
  const fileRef = React.useRef();
  const [uploading, setUploading] = React.useState(false);
  const [uploadErr, setUploadErr] = React.useState("");

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true); setUploadErr("");
    const results = [];
    for (const file of files) {
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(_base + '/api/public_upload.php', {method:'POST', credentials:'same-origin', body:fd});
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'อัปโหลดล้มเหลว');
        results.push({n: json.orig, s: json.size, tmp: json.tmp});
      } catch(err) {
        setUploadErr(err.message);
      }
    }
    if (results.length) addFiles(results);
    setUploading(false);
    e.target.value = '';
  };

  return (
    <div className="grid" style={{gap:18}}>
      <div className="field">
        <label>หัวข้อsubject <span className="req">*</span></label>
        <input className="input" placeholder="สรุปsubjectโดยย่อ เช่น ร้องเรียนการจัดซื้อจัดจ้างไม่โปร่งใส"
          value={data.subject} onChange={e=>set("subject",e.target.value)} />
      </div>
      <div className="field">
        <label>หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง</label>
        <input className="input" placeholder="เช่น วิทยาลัยเทคนิค... / สำนัก... (ถ้าทราบ)"
          value={data.agency} onChange={e=>set("agency",e.target.value)} />
      </div>
      <div className="field">
        <label>รายละเอียดของsubject <span className="req">*</span></label>
        <textarea className="textarea" placeholder="โปรดอธิบายเหตุการณ์ วันเวลา สถานที่ บุคคลที่เกี่ยวข้อง และข้อเท็จจริงให้ครบถ้วน"
          value={data.detail} onChange={e=>set("detail",e.target.value)} />
        <span className="help">ระบุรายละเอียดอย่างน้อย 10 ตัวอักษร · ปัจจุบัน {data.detail.length} ตัวอักษร</span>
      </div>
      <div className="field">
        <label>แนบไฟล์หลักฐาน</label>
        <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.zip,.docx,.xlsx"
          style={{display:"none"}} onChange={handleFiles} />
        <div className="dropzone" onClick={()=>!uploading && fileRef.current.click()} style={{cursor:uploading?"not-allowed":"pointer"}}>
          {uploading
            ? <><LoadingSpinner/><div style={{marginTop:8,fontSize:14}}>กำลังอัปโหลด...</div></>
            : <>
                <Icon name="paperclip" style={{width:24,height:24,color:"var(--maroon)",margin:"0 auto 8px"}}/>
                <div style={{fontWeight:600,fontSize:14}}>คลิกเพื่อแนบไฟล์</div>
                <div className="help" style={{marginTop:4}}>รองรับ PDF, JPG, PNG, ZIP, DOCX, XLSX · ไม่เกิน {maxUploadLabel()} to ไฟล์</div>
              </>}
        </div>
        {uploadErr && <div className="notice notice-warn" style={{marginTop:8}}><Icon name="alert"/><div>{uploadErr}</div></div>}
        {data.files.length>0 &&
          <div className="grid" style={{gap:8,marginTop:10}}>
            {data.files.map((f,i)=>(
              <div key={i} className="file-row">
                <Icon name="file" style={{width:18,height:18,color:"var(--maroon)"}}/>
                <span style={{fontWeight:500}}>{f.n}</span>
                <span className="fmeta">{f.s}</span>
                <button className="icon-btn" style={{width:28,height:28,marginLeft:"auto"}}
                  onClick={(e)=>{e.stopPropagation();set("files",data.files.filter((_,j)=>j!==i));}}>
                  <Icon name="x" style={{width:14,height:14}}/>
                </button>
              </div>
            ))}
          </div>}
      </div>
    </div>
  );
}

function Step3({ data, set }) {
  return (
    <div className="grid" style={{gap:18}}>
      <div className="notice notice-info"><Icon name="shieldCheck"/><div>โปรดอ่านและยินยอมการเก็บรวบรวมข้อมูลส่วนบุคคลก่อนดำเนินการto </div></div>
      <div className={"check "+(data.pdpa?"on":"")} onClick={()=>set("pdpa",!data.pdpa)} style={{alignItems:"flex-start"}}>
        <span className="box"><Icon name="check"/></span>
        <span>ข้าพเจ้ายินยอมให้Office of the Vocational Education Commissionเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคลข้างต้น เพื่อวัตถุประสงค์ในการพิจารณาและดำเนินการsubjectร้องเรียน–ร้องทุกข์เท่านั้น ตามพระราชบัญญัติPersonal Data Protection พ.ศ. 2562 <span className="req">*</span></span>
      </div>
    </div>
  );
}

function Step4({ data }) {
  const typeLabel = {complaint:"ร้องเรียน",grievance:"ร้องทุกข์",tip:"แจ้งเบาะแส"}[data.type];
  return (
    <div className="grid" style={{gap:20}}>
      <div className="notice notice-info"><Icon name="info"/><div>โปรดตรวจทานข้อมูลก่อนยืนยัน เมื่อยื่นแล้วระบบจะออกTracking Code (Ticket) และส่งอีเมลยืนยันให้ท่าน</div></div>
      <dl className="kv">
        <dt>วิธีการยื่น</dt><dd>{data.identity==="named"?"ระบุตัวตน":"ไม่ประสงค์ออกนาม"}</dd>
        <dt>Category/Subject</dt><dd>{typeLabel}</dd>
        <dt>หัวข้อsubject</dt><dd>{data.subject||"—"}</dd>
        <dt>หน่วยงานเกี่ยวข้อง</dt><dd>{data.agency||"—"}</dd>
        <dt>รายละเอียด</dt><dd style={{fontWeight:400,color:"var(--ink-2)"}}>{data.detail||"—"}</dd>
        <dt>ไฟล์แนบ</dt><dd>{data.files.length?data.files.map(f=>f.n).join(", "):"ไม่มี"}</dd>
        <dt>ผู้ร้อง</dt><dd>{data.identity==="anon"?"ไม่ประสงค์ออกนาม":(data.name||"—")}{data.position?" · "+data.position:""}</dd>
        <dt>อีเมลติดto กลับ</dt><dd>{data.email||"—"}</dd>
        {data.phone && <><dt>เบอร์โทรศัพท์</dt><dd>{data.phone}</dd></>}
      </dl>
    </div>
  );
}

function SubmitSuccess({ ticket, data, go }) {
  return (
    <div className="container fade-in" style={{maxWidth:620,padding:"60px 28px",textAlign:"center"}}>
      <div style={{width:84,height:84,borderRadius:"50%",background:"var(--ok-bg)",display:"grid",placeItems:"center",margin:"0 auto 22px"}}>
        <Icon name="checkCircle" style={{width:42,height:42,color:"var(--ok)"}}/>
      </div>
      <h1 style={{fontSize:27}}>ยื่นsubjectเรียบร้อยแล้ว</h1>
      <p className="muted" style={{marginTop:10,marginBottom:24}}>ระบบได้รับsubjectของท่านและส่งอีเมลยืนยันไปยัง <b style={{color:"var(--ink)"}}>{data.email}</b> แล้ว</p>
      <div className="card card-pad" style={{textAlign:"left",padding:24}}>
        <div className="muted sm">รหัสติดตามsubject (Ticket Code)</div>
        <div className="between" style={{marginTop:6}}>
          <div className="code" style={{fontSize:26}}>{ticket}</div>
          <span className="badge badge-info"><span className="dot"></span>รับsubject</span>
        </div>
        <hr className="hr" style={{margin:"18px 0"}}/>
        <div className="notice notice-warn"><Icon name="info"/><div>โปรดบันทึกรหัสนี้ไว้ ท่านสามารถใช้รหัสร่วมกับอีเมลเพื่อTrack statusได้ตลอดเวลา โดยจะเห็นเฉพาะสถานะย่อเพื่อความปลอดภัย</div></div>
      </div>
      <div className="row" style={{justifyContent:"center",marginTop:24}}>
        <button className="btn btn-outline" onClick={()=>go("home")}>Return Home</button>
        <button className="btn btn-primary" onClick={()=>go("track",{ticket})}><Icon name="search" style={{width:16,height:16}}/> Track status</button>
      </div>
    </div>
  );
}

/* ---------------- Track status ---------------- */
const COOLDOWN_SEC = 60;

function TrackStatus({ go, preset }) {
  const [code, setCode] = useState(preset?.ticket || "");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(null); // Date
  const [secondsLeft, setSecondsLeft] = useState(0);

  // countdown timer
  useEffect(() => {
    if (!cooldownUntil) return;
    const tick = () => {
      const s = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (s <= 0) { setCooldownUntil(null); setSecondsLeft(0); }
      else setSecondsLeft(s);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  useEffect(() => {
    if (preset?.ticket) doSearch(preset.ticket);
  }, []);

  const maskSubject = (s, emailOk) => {
    if (!s) return "—";
    const chars = [...s]; // รองรับ Unicode/ภาษาไทย
    const len = chars.length;
    if (len <= 3) return chars[0] + "●".repeat(len - 1);
    // แสดง 3 ตัวแรก + ●●● + 2 ตัวสุดท้าย ถ้าอีเมลถูก แสดงเพิ่มอีกเล็กน้อย
    const show = emailOk ? Math.min(5, Math.floor(len * 0.3)) : 3;
    const tail = emailOk ? 3 : 2;
    return chars.slice(0, show).join('') + "●●●" + chars.slice(-tail).join('');
  };

  const doSearch = async (overrideCode) => {
    if (cooldownUntil && Date.now() < cooldownUntil) return;
    const q = (overrideCode || code).trim();
    if (!q) return;
    setLoading(true); setNotFound(false); setSearched(false);
    try {
      const data = await api.trackCase(q, email.trim());
      setResult(data); setSearched(true);
    } catch {
      setNotFound(true); setSearched(true); setResult(null);
      setCooldownUntil(Date.now() + COOLDOWN_SEC * 1000);
      setSecondsLeft(COOLDOWN_SEC);
    } finally {
      setLoading(false);
    }
  };
  const pubSteps = ["รับsubject","คัดกรอง","แปลงเป็นสำนวน","ดำเนินการ","แจ้งผล"];
  const stepOf = (s)=>({received:0,screening:1,rejected:1,case:2,assigned:3,investigating:3,reporting:3,closed:4}[s]??0);

  return (
    <div className="container fade-in" style={{maxWidth:760,padding:"40px 28px 80px"}}>
      <button className="btn btn-ghost btn-sm" onClick={()=>go("home")} style={{marginBottom:14}}><Icon name="chevL" style={{width:16,height:16}}/> Return Home</button>
      <h1 style={{fontSize:26}}>Track status</h1>
      <p className="muted" style={{marginTop:6,marginBottom:24}}>Enter your tracking code and the email address used for your submission to view the status. (For security reasons, the system will display only a summary status and will not reveal any personal information.)</p>

      <div className="card card-pad">
        <div className="grid" style={{gridTemplateColumns:"1.2fr 1fr auto",gap:12,alignItems:"flex-end"}}>
          <div className="field"><label>Tracking Code (Ticket)</label>
            <input className="input" placeholder="For example, A3F8C20D91" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} /></div>
          <div className="field"><label>Email address used for submission</label>
            <input className="input" placeholder="you@email.com" value={email} onChange={e=>setEmail(e.target.value)} /></div>
          <button className="btn btn-primary" onClick={()=>doSearch()} disabled={loading || !!cooldownUntil} style={{height:43}}><Icon name="search" style={{width:16,height:16}}/> ค้นหา</button>
        </div>
      </div>

      {loading && <SkeletonCard lines={5}/>}
      {searched && result &&
        <div className="card card-pad fade-in" style={{marginTop:20}}>
          <div className="between" style={{flexWrap:"wrap",gap:12}}>
            <div>
              <div className="muted sm">รหัสติดตาม</div>
              <div className="code" style={{fontSize:20}}>{result.track_token || result.id}</div>
            </div>
            <StatusBadge s={result.status} full/>
          </div>
          {result.subject &&
            <div style={{marginTop:10,padding:"10px 14px",background:"var(--surface-2)",borderRadius:8,display:"flex",alignItems:"center",gap:10}}>
              <Icon name="file" style={{width:16,height:16,color:"var(--maroon)",flex:"none"}}/>
              <span className="sm" style={{color:"var(--ink-2)"}}>หัวข้อsubject:</span>
              <span style={{fontWeight:600,letterSpacing:"0.03em"}}>{maskSubject(result.subject, result.email_ok)}</span>
              {!result.email_ok && <span className="muted tiny" style={{marginLeft:"auto"}}>ระบุอีเมลที่ถูกต้องเพื่อดูเพิ่มเติม</span>}
            </div>}
          <hr className="hr" style={{margin:"18px 0"}}/>
          {/* Timeline SLA steps */}
          {result.steps && result.steps.length > 0 ? (
            <div style={{display:"grid",gap:0}}>
              {result.steps.map((st,i)=>{
                const done = st.ev_status === 'done';
                const active = st.ev_status === 'active';
                const ts = done ? st.completed_at : (active ? st.started_at : null);
                const dateStr = ts ? (() => {
                  const d = new Date(ts);
                  const thY = d.getFullYear() + 543;
                  const mo = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][d.getMonth()+1];
                  const hh = String(d.getHours()).padStart(2,'0');
                  const mm = String(d.getMinutes()).padStart(2,'0');
                  return `${d.getDate()} ${mo} ${thY} ${hh}:${mm}`;
                })() : null;
                const isLast = i === result.steps.length - 1;
                return (
                  <div key={i} style={{display:"flex",gap:14,alignItems:"flex-start"}}>
                    {/* dot + line */}
                    <div style={{display:"flex",flexDirection:"column",alignItems:"center",width:28,flexShrink:0}}>
                      <div style={{
                        width:28,height:28,borderRadius:"50%",display:"grid",placeItems:"center",flexShrink:0,
                        background: done ? "var(--ok-bg)" : active ? "var(--maroon)" : "var(--surface-2)",
                        border: active ? "2px solid var(--maroon)" : done ? "2px solid var(--ok)" : "2px solid var(--border)",
                      }}>
                        {done
                          ? <Icon name="check" style={{width:13,height:13,color:"var(--ok)"}}/>
                          : active
                            ? <div style={{width:8,height:8,borderRadius:"50%",background:"#fff"}}/>
                            : <div style={{width:8,height:8,borderRadius:"50%",background:"var(--ink-4)"}}/>}
                      </div>
                      {!isLast && <div style={{width:2,flex:1,minHeight:20,background:"var(--border)",margin:"2px 0"}}/>}
                    </div>
                    {/* content */}
                    <div style={{paddingBottom: isLast?0:16,flex:1}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                        <span style={{fontWeight:600,fontSize:14,color: done?"var(--ok)":active?"var(--maroon)":"var(--ink-3)"}}>{st.label||st.step_key}</span>
                        {st.sla_days && <span className="badge" style={{fontSize:11,opacity:.8}}>{st.sla_days} วัน</span>}
                        {active && <span className="badge" style={{background:"var(--maroon)",color:"#fff",fontSize:11}}>กำลังดำเนินการ</span>}
                      </div>
                      {dateStr && <div className="muted tiny" style={{marginTop:2}}>
                        {done?"เสร็จสิ้น":"เริ่ม"}: {dateStr}
                      </div>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="stepper" style={{marginBottom:8}}>
              {pubSteps.map((s,i)=>{
                const cur = stepOf(result.status);
                return (<React.Fragment key={i}>
                  <div className={"step "+(i===cur?"active":i<cur?"done":"")}>
                    <div className="num">{i+1}</div>
                    <div className="stt">{s}</div>
                  </div>
                  {i<pubSteps.length-1 && <div className={"bar "+(i<cur?"done":"")}></div>}
                </React.Fragment>);
              })}
            </div>
          )}
          <div className="notice notice-info" style={{marginTop:18}}><Icon name="info"/><div>subjectของท่านอยู่ระหว่างการดำเนินการของLegal Affairs Group หากต้องการข้อมูลเพิ่มเติม เจ้าหน้าที่จะติดto กลับผ่านช่องทางที่ท่านให้ไว้</div></div>
          <div className="muted tiny" style={{marginTop:14}}>อัปเดตล่าสุด: {thDate(result.received)} · ช่องทางยื่น: {result.channel}</div>
        </div>}
      {searched && notFound && (
        <div className="fade-in" style={{marginTop:20,borderRadius:14,overflow:'hidden',border:'1.5px solid var(--warn,#f59e0b)',background:'color-mix(in srgb,var(--warn,#f59e0b) 8%,var(--surface))'}}>
          <div style={{padding:'18px 22px',display:'flex',gap:14,alignItems:'flex-start'}}>
            <div style={{width:40,height:40,borderRadius:'50%',background:'color-mix(in srgb,var(--warn,#f59e0b) 18%,transparent)',display:'grid',placeItems:'center',flexShrink:0}}>
              <Icon name="alert" style={{width:20,height:20,color:'var(--warn,#d97706)'}}/>
            </div>
            <div style={{flex:1}}>
              <div style={{fontWeight:700,fontSize:15,marginBottom:4,color:'var(--ink)'}}>ไม่พบsubjectที่ตรงกับรหัสที่ระบุ</div>
              <div style={{fontSize:13,color:'var(--ink-2)',lineHeight:1.7}}>
                โปรดตรวจสอบรหัสติดตามและอีเมลให้ถูกต้อง<br/>
                <b>เพื่อความปลอดภัย</b> ระบบจะอนุญาตให้ค้นหาอีกครั้งใน&nbsp;
                <span style={{fontWeight:700,fontVariantNumeric:'tabular-nums',color:'var(--warn,#d97706)',fontSize:15}}>
                  {secondsLeft > 0 ? `${secondsLeft} วินาที` : 'ไม่กี่วินาที'}
                </span>
              </div>
              {secondsLeft > 0 && (
                <div style={{marginTop:10,height:5,borderRadius:3,background:'var(--border)',overflow:'hidden'}}>
                  <div style={{
                    height:'100%',borderRadius:3,
                    background:'var(--warn,#f59e0b)',
                    width:`${(secondsLeft / COOLDOWN_SEC) * 100}%`,
                    transition:'width 0.5s linear',
                  }}/>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

Object.assign(window, { ThemeToggle, PubHeader, PubFooter, PublicHome, ComplaintForm, TrackStatus });
