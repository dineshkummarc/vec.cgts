/* ============================================================
   admin-directors.jsx — แดชบอร์ดผู้บริหาร
   Director, Legal Affairs Group (ติดตามการสอบสวน) · Director of the Legal Affairs Office (ภาพรวม)
   ============================================================ */

/* ---------------- Charts ---------------- */
function GroupedBars({ data, height = 170 }) {
  const max = Math.max(1, ...data.flatMap(d=>[d.a,d.b]));
  return (
    <div className="bars" style={{height}}>
      {data.map((d,i)=>(
        <div key={i} className="b">
          <div style={{display:"flex",gap:5,alignItems:"flex-end",width:"100%",justifyContent:"center",height:"100%"}}>
            <div className="bar" style={{height:(d.a/max*100)+"%",background:"var(--maroon)",maxWidth:18}} title={"รับเข้า "+d.a}></div>
            <div className="bar" style={{height:(d.b/max*100)+"%",background:"var(--gold)",maxWidth:18}} title={"finish "+d.b}></div>
          </div>
          <div className="bl">{d.l}</div>
        </div>
      ))}
    </div>
  );
}

function Donut({ segments, total, label, center, fmt }) {
  const R=52, C=2*Math.PI*R; let off=0;
  return (
    <div style={{display:"flex",alignItems:"center",gap:24}}>
      <svg width="140" height="140" viewBox="0 0 140 140" style={{flex:"none"}}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="18"/>
        {segments.map((s,i)=>{
          const len = total ? s.v/total*C : 0;
          const el = <circle key={i} cx="70" cy="70" r={R} fill="none" stroke={s.c} strokeWidth="18"
            strokeDasharray={`${len} ${C-len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" strokeLinecap="butt"/>;
          off += len; return el;
        })}
        <text x="70" y="65" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--ink)" style={{fontFamily:"var(--fs)"}}>{center ?? total}</text>
        <text x="70" y="85" textAnchor="middle" fontSize="11" fill="var(--ink-3)" style={{fontFamily:"var(--fs)"}}>{label}</text>
      </svg>
      <div className="legend">
        {segments.map((s,i)=>(
          <div key={i} className="lg"><span className="sw" style={{background:s.c}}></span><span style={{flex:1}}>{s.l}</span><b className="tnum">{fmt ? fmt(s.v) : s.v}</b></div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- การใช้พื้นที่ดิสก์ (เฉพาะผู้ดูแลระบบ) ---------------- */
function fmtBytes(b) {
  if (b == null) return '—';
  const u = ['B','KB','MB','GB','TB']; let i = 0; let v = Number(b);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (i === 0 ? v : v.toFixed(v >= 100 ? 0 : 1)) + ' ' + u[i];
}
function DiskUsageCard({ wide = false }) {
  const [d, setD] = React.useState(null);
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const load = (refresh) => {
    setBusy(true); setErr('');
    apiFetch('/api/disk.php' + (refresh ? '?refresh=1' : '')).then(setD).catch(e => setErr(e.message)).finally(() => setBusy(false));
  };
  React.useEffect(() => { load(false); }, []);
  const pct = d && d.total ? Math.round(d.used / d.total * 100) : 0;
  const tone = pct >= 90 ? 'var(--danger)' : pct >= 75 ? 'var(--sla-a)' : 'var(--ok)';
  return (
    <div className="card card-pad">
      <div className="between" style={{marginBottom:18}}>
        <h3 style={{fontSize:16}}>พื้นที่ดิสก์เซิร์ฟเวอร์{d ? ' (' + d.drive + ')' : ''}</h3>
        <button className="btn btn-ghost btn-sm" onClick={() => load(true)} disabled={busy} title="คำนวณขนาดไฟล์แนบใหม่">
          <Icon name="refresh" style={{width:14,height:14}}/> {busy ? 'กำลังโหลด…' : 'รีเฟรช'}</button>
      </div>
      {err && <div className="notice notice-warn" style={{margin:0}}><Icon name="alert"/><div>{err}</div></div>}
      {!d && !err && <div className="disk-wide"><Skel w={140} h={140} r={70}/><div><Skel h={8} style={{marginBottom:10}}/><Skel w="60%" h={10}/></div></div>}
      {d && <div className={wide ? 'disk-wide' : ''}>
        <Donut total={d.total} center={pct + '%'} label="ใช้งานแล้ว" fmt={fmtBytes} segments={[
          {l:'ไฟล์แนบของระบบ', v:d.uploads, c:'var(--maroon)'},
          {l:'ใช้งานอื่น ๆ', v:Math.max(0, d.used - d.uploads), c:'var(--gold)'},
          {l:'พื้นที่ว่าง', v:d.free, c:'var(--surface-3)'},
        ]}/>
        <div>
        <div className="progress" style={{height:8,marginTop:wide ? 0 : 16}}><i style={{width:pct + '%',background:tone}}></i></div>
        <div className="between tiny muted" style={{marginTop:6}}>
          <span>ใช้ไป {fmtBytes(d.used)} จาก {fmtBytes(d.total)}</span><span style={{color:tone,fontWeight:600}}>ว่าง {fmtBytes(d.free)}</span>
        </div>
        <div className="tiny faint" style={{marginTop:8}}>
          ไฟล์แนบ {d.uploads_files.toLocaleString()} ไฟล์ · ฐานข้อมูล {fmtBytes(d.db)} · คำนวณเมื่อ {d.cached_at}
        </div>
        {pct >= 90 && <div className="notice notice-err" style={{margin:'10px 0 0'}}><Icon name="alert"/><div className="sm">พื้นที่ดิสก์ใกล้เต็ม — ควรสำรองและย้ายไฟล์เก่า หรือขยายพื้นที่</div></div>}
        </div>
      </div>}
      {d && <DiskTrend history={d.history} total={d.total} used={d.used}/>}
    </div>
  );
}

/* ---------------- แนวโน้มการใช้พื้นที่ดิสก์ (รายวัน / รายเดือน / รายปี) ---------------- */
const DISK_TH_MON = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
function diskThDate(iso) { const [y,m,d] = iso.split('-').map(Number); return d + ' ' + DISK_TH_MON[m-1] + ' ' + String(y + 543).slice(-2); }

/** อัตราเพิ่ม (bytes/วัน) ด้วย linear regression จากข้อมูลรายวันช่วง 90 วันล่าสุด */
function diskSlope(rows, key) {
  if (rows.length < 2) return null;
  const last = new Date(rows[rows.length-1].d);
  const pts = rows.filter(r => (last - new Date(r.d)) / 864e5 <= 90)
                  .map(r => [(new Date(r.d) - last) / 864e5, key(r)]);
  if (pts.length < 2) return null;
  const n = pts.length, mx = pts.reduce((a,p)=>a+p[0],0)/n, my = pts.reduce((a,p)=>a+p[1],0)/n;
  const sxx = pts.reduce((a,p)=>a+(p[0]-mx)**2,0);
  if (!sxx) return null;
  return pts.reduce((a,p)=>a+(p[0]-mx)*(p[1]-my),0) / sxx;
}

function DiskTrend({ history, total, used }) {
  const [period, setPeriod] = React.useState('day');
  const [metric, setMetric] = React.useState('disk');
  const key = metric === 'disk' ? (r => r.u) : (r => r.up + r.db);

  const points = React.useMemo(() => {
    const rows = history || [];
    if (period === 'day') return rows.slice(-30).map(r => ({ l: diskThDate(r.d), s: diskThDate(r.d), v: key(r) }));
    const by = {};                      // ค่าล่าสุดของแต่ละเดือน/ปี
    rows.forEach(r => { by[period === 'month' ? r.d.slice(0,7) : r.d.slice(0,4)] = r; });
    return Object.keys(by).sort().slice(period === 'month' ? -12 : -5).map(k => {
      const y = Number(k.slice(0,4)) + 543;
      const l = period === 'month' ? DISK_TH_MON[Number(k.slice(5,7))-1] + ' ' + String(y).slice(-2) : String(y);
      return { l, s: l, v: key(by[k]) };
    });
  }, [history, period, metric]);

  const slope = React.useMemo(() => diskSlope(history || [], key), [history, metric]);
  const span = (history || []).length >= 2
    ? Math.round((new Date(history[history.length-1].d) - new Date(history[0].d)) / 864e5) : 0;

  /* คาดการณ์ (เฉพาะทั้งดิสก์) */
  let forecast = null;
  if (metric === 'disk' && slope > 0 && total) {
    const at = (ratio) => { const days = (total * ratio - used) / slope; return days > 0 ? days : 0; };
    const when = (days) => { const d = new Date(Date.now() + days * 864e5); return d.getDate() + ' ' + DISK_TH_MON[d.getMonth()] + ' ' + (d.getFullYear() + 543); };
    const fmtDays = (days) => days < 1 ? 'ถึงแล้ว' : days < 60 ? `ภายใน ~${Math.round(days)} วัน` : days < 730 ? `ภายใน ~${Math.round(days/30)} เดือน` : `ภายใน ~${(days/365).toFixed(1)} ปี`;
    forecast = [0.8, 0.9, 1].map(r => ({ r, days: at(r) })).map(x => ({ ...x, txt: x.days < 1 ? 'ถึงแล้ว' : fmtDays(x.days) + ' (' + when(x.days) + ')' }));
  }

  /* ── กราฟ ── */
  const W = 720, H = 210, PL = 64, PR = 16, PT = 14, PB = 28;
  const max = Math.max(1, ...points.map(p => p.v)) * 1.2;
  const x = (i) => points.length === 1 ? PL + (W-PL-PR)/2 : PL + i * (W-PL-PR) / (points.length-1);
  const y = (v) => PT + (1 - v / max) * (H-PT-PB);
  const line = points.map((p,i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  const area = points.length ? line + ` L${x(points.length-1).toFixed(1)} ${H-PB} L${x(0).toFixed(1)} ${H-PB} Z` : '';
  const step = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div style={{marginTop:22,paddingTop:18,borderTop:'1px solid var(--line)'}}>
      <div className="between" style={{flexWrap:'wrap',gap:10,marginBottom:12}}>
        <div style={{fontWeight:600,fontSize:14.5}}>แนวโน้มการใช้พื้นที่</div>
        <div className="vcenter" style={{gap:8,flexWrap:'wrap'}}>
          <div className="seg seg-sm">
            {[['disk','ทั้งดิสก์'],['sys','ข้อมูลระบบ']].map(([k,l]) => <button key={k} className={metric===k?'active':''} onClick={()=>setMetric(k)}>{l}</button>)}
          </div>
          <div className="seg seg-sm">
            {[['day','รายวัน'],['month','รายเดือน'],['year','รายปี']].map(([k,l]) => <button key={k} className={period===k?'active':''} onClick={()=>setPeriod(k)}>{l}</button>)}
          </div>
        </div>
      </div>

      {points.length < 2 ? (
        <div className="notice notice-info" style={{margin:0}}><Icon name="info"/><div className="sm">
          เริ่มเก็บประวัติการใช้พื้นที่แล้ว ระบบจะบันทึกวันละครั้งโดยอัตโนมัติ — กราฟแนวโน้ม{period==='day'?'รายวัน':period==='month'?'รายเดือน':'รายปี'}จะแสดงเมื่อมีข้อมูลอย่างน้อย 2 {period==='day'?'วัน':period==='month'?'เดือน':'ปี'}
        </div></div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} style={{width:'100%',height:'auto',display:'block'}} role="img" aria-label="กราฟแนวโน้มการใช้พื้นที่ดิสก์">
          <defs>
            <linearGradient id="diskArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--maroon)" stopOpacity=".22"/>
              <stop offset="100%" stopColor="var(--maroon)" stopOpacity="0"/>
            </linearGradient>
          </defs>
          {[0, .25, .5, .75, 1].map(f => (
            <g key={f}>
              <line x1={PL} x2={W-PR} y1={y(max*f)} y2={y(max*f)} stroke="var(--line)" strokeDasharray={f ? '3 4' : ''}/>
              <text x={PL-8} y={y(max*f)+4} textAnchor="end" fontSize="10.5" fill="var(--ink-3)">{fmtBytes(max*f)}</text>
            </g>
          ))}
          <path d={area} fill="url(#diskArea)"/>
          <path d={line} fill="none" stroke="var(--maroon)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
          {points.map((p,i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(p.v)} r={i === points.length-1 ? 4.5 : 3} fill={i === points.length-1 ? 'var(--maroon)' : 'var(--surface)'} stroke="var(--maroon)" strokeWidth="1.8">
                <title>{p.s}: {fmtBytes(p.v)}{i ? ' (' + (p.v >= points[i-1].v ? '+' : '−') + fmtBytes(Math.abs(p.v - points[i-1].v)) + ')' : ''}</title>
              </circle>
              {(i % step === 0 || i === points.length-1) && (points.length - 1 - i >= step || i === points.length-1) &&
                <text x={x(i)} y={H-8} textAnchor="middle" fontSize="10.5" fill="var(--ink-3)">{p.l}</text>}
            </g>
          ))}
        </svg>
      )}

      <div className="disk-stats">
        <div><div className="tiny muted">อัตราเพิ่มเฉลี่ย</div>
          <b className="tnum">{slope == null ? '—' : (slope >= 0 ? '+' : '−') + fmtBytes(Math.abs(slope)) + ' / วัน'}</b>
          <div className="tiny faint">{slope == null ? 'ยังมีข้อมูลไม่พอ' : `≈ ${slope >= 0 ? '+' : '−'}${fmtBytes(Math.abs(slope*30))} / เดือน · ${slope >= 0 ? '+' : '−'}${fmtBytes(Math.abs(slope*365))} / ปี`}</div></div>
        {metric === 'disk' ? (forecast ? forecast.map(f => (
          <div key={f.r}><div className="tiny muted">{f.r === 1 ? 'คาดว่าดิสก์เต็ม' : `คาดว่าใช้ถึง ${f.r*100}%`}</div>
            <b style={{color: f.days < 90 ? 'var(--danger)' : f.days < 365 ? 'var(--sla-a)' : 'var(--ok)'}}>{f.txt.split(' (')[0]}</b>
            <div className="tiny faint">{f.txt.includes('(') ? f.txt.slice(f.txt.indexOf('(')+1, -1) : '—'}</div></div>
        )) : <div><div className="tiny muted">คาดการณ์วันที่ดิสก์เต็ม</div><b>{slope == null ? '—' : 'ไม่เพิ่มขึ้น'}</b>
              <div className="tiny faint">{slope == null ? 'ต้องมีข้อมูลอย่างน้อย 2 วัน' : 'ช่วง 90 วันล่าสุดการใช้งานคงที่หรือลดลง'}</div></div>)
        : <div><div className="tiny muted">ข้อมูลระบบตอนนี้</div><b className="tnum">{points.length ? fmtBytes(points[points.length-1].v) : '—'}</b>
            <div className="tiny faint">ไฟล์แนบ + ฐานข้อมูล</div></div>}
      </div>
      <div className="tiny faint" style={{marginTop:8}}>
        คำนวณจากข้อมูลรายวัน {span ? `${span + 1} วัน` : ''} (ใช้ช่วง 90 วันล่าสุดในการคาดการณ์) — เป็นค่าประมาณเพื่อวางแผนขยายพื้นที่
      </div>
    </div>
  );
}

/* ---------------- Director, Legal Affairs Group — ติดตามการสอบสวน ---------------- */
function DirLegalDashboard({ cases, officers, openCase, setView }) {
  const active = cases.filter(c=>["assigned","investigating","reporting"].includes(c.status));
  const slaOrder = {r:0,a:1,g:2};
  const monitor = [...cases].filter(c=>c.status!=="closed"&&c.status!=="received"&&c.status!=="screening")
    .sort((a,b)=>slaOrder[a.sla]-slaOrder[b.sla] || b.progress-a.progress);
  const cnt=(f)=>cases.filter(f).length;
  const byOfficer = (officers||[]).map(o=>({...o, cases:cases.filter(c=>c.assignee===o.id && c.status!=="closed")}));

  return (
    <div className="fade-in">
      <PageHead title="ติดตามการสอบสวน — Legal Affairs Group" sub="กำกับความคืบหน้าและกำหนดเวลาของแต่ละสำนวน ตามสายงานวินัยและกฎหมาย">
        <button className="btn btn-outline" onClick={()=>setView("cases")}><Icon name="inbox" style={{width:16,height:16}}/> สำนวนทั้งหมด</button>
      </PageHead>

      <div className="grid" style={{gridTemplateColumns:"repeat(4,1fr)",marginBottom:22}}>
        <StatCard ic="layers" lbl="สำนวนในกลุ่ม (ดำเนินการ)" num={active.length} sub="ทั้งสายวินัยและกฎหมาย" tone="maroon"/>
        <StatCard ic="clock" lbl="อยู่ระหว่างสอบสวน" num={cnt(c=>c.status==="investigating")} sub="นิติกรกำลังดำเนินการ" tone="info"/>
        <StatCard ic="alert" lbl="เกินกำหนด SLA" num={cnt(c=>c.sla==="r"&&c.status!=="closed")} sub="ต้องเร่งรัดติดตาม" tone="danger"/>
        <StatCard ic="forward" lbl="รอเสนอ/อนุมัติ" num={cnt(c=>c.status==="reporting")} sub="รอเสนอตามลำดับชั้น" tone="warn"/>
      </div>

      <div className="grid" style={{gridTemplateColumns:"1.7fr 1fr",alignItems:"start"}}>
        <div className="card">
          <div className="card-h"><h3>เฝ้าระวังกำหนดเวลา (SLA Monitor)</h3><span className="tiny faint">เรียงตามความเสี่ยง</span></div>
          <div className="card-pad" style={{display:"flex",flexDirection:"column",gap:0}}>
            {monitor.map((c,i)=>{
              const o=officerById(officers, c.assignee);
              return (
                <div key={c.id} onClick={()=>openCase(c.id)} style={{cursor:"pointer",padding:"14px 0",borderBottom:i<monitor.length-1?"1px solid var(--line)":"none"}}>
                  <div className="between" style={{marginBottom:7}}>
                    <div className="vcenter" style={{gap:9}}>
                      <span className="code sm">{c.id}</span>
                      <span className="badge badge-maroon" style={{fontSize:11}}>{TRACKS[c.track]?.label||c.track}</span>
                    </div>
                    <SLAText s={c.sla}/>
                  </div>
                  <div className="sm" style={{fontWeight:500,marginBottom:8,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.subject}</div>
                  <div className="progress"><i style={{width:c.progress+"%",background:c.sla==="r"?"var(--sla-r)":c.sla==="a"?"var(--sla-a)":"var(--maroon)"}}></i></div>
                  <div className="between tiny muted" style={{marginTop:6}}>
                    <span className="vcenter" style={{gap:6}}>{o&&<span className="avatar avatar-sm">{o.init}</span>}{o?o.name:"ยังไม่มอบหมาย"}</span>
                    <span>{c.progress}% · ครบกำหนด {thDate(c.due)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid" style={{gap:16}}>
          <div className="card">
            <div className="card-h"><h3>ภาระงานนิติกร</h3></div>
            <div className="card-pad" style={{display:"flex",flexDirection:"column",gap:14}}>
              {byOfficer.map(o=>(
                <div key={o.id}>
                  <div className="between" style={{marginBottom:6}}>
                    <div className="vcenter" style={{gap:9}}><span className="avatar avatar-sm">{o.init}</span><div><div className="sm" style={{fontWeight:600}}>{o.name}</div><div className="faint tiny">{o.group.replace("กลุ่มงาน","")}</div></div></div>
                    <span className="badge badge-maroon">{o.cases.length} subject</span>
                  </div>
                  <div className="progress" style={{height:6}}><i style={{width:Math.min(o.cases.length/6*100,100)+"%"}}></i></div>
                </div>
              ))}
            </div>
          </div>
          <div className="card card-pad">
            <h3 style={{fontSize:15,marginBottom:14}}>สัดส่วนตามสายงาน</h3>
            <Donut total={cases.length} label="สำนวน" segments={[
              {l:"ด้านวินัย",v:cases.filter(c=>c.track==="discipline").length,c:"var(--maroon)"},
              {l:"ด้านกฎหมาย",v:cases.filter(c=>c.track==="legal").length,c:"var(--gold)"},
            ]}/>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- ผอ.สำนัก (ชื่อตามค่าตั้ง office_name) — ภาพรวม ---------------- */
function DirAdminDashboard({ cases, officers, setView }) {
  const total = cases.length;
  const closed = cases.filter(c=>c.status==="closed").length;
  const onTime = cases.filter(c=>c.sla==="g").length;
  const overdue = cases.filter(c=>c.sla==="r"&&c.status!=="closed").length;
  const pending = cases.filter(c=>c.status!=="closed").length;
  const compliance = total ? Math.round(onTime/total*100) : 0;
  // กราฟรายเดือนจากข้อมูลจริง: รับเข้า (ตามวันรับsubject) และfinish (ตามวันClose subject) 6 เดือนล่าสุด
  const monthly = React.useMemo(() => {
    const THMON = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
    const ym = (d) => d ? String(d).slice(0,7) : null; // YYYY-MM
    let maxYM = null;
    const consider = (v) => { if (v && (!maxYM || v > maxYM)) maxYM = v; };
    cases.forEach(c => { consider(ym(c.received)); consider(ym(c.closed_at)); });
    // ยึดหน้าต่าง 6 เดือนไว้ที่เดือนล่าสุดที่มีความเคลื่อนไหวจริง (ถ้าไม่มีข้อมูลเลยใช้เดือนปัจจุบัน)
    if (!maxYM) {
      const now = new Date();
      maxYM = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    }
    const [my, mm] = maxYM.split('-').map(Number);
    const recv = {}, done = {};
    cases.forEach(c => {
      const r = ym(c.received);   if (r) recv[r] = (recv[r]||0) + 1;
      const d = ym(c.closed_at);  if (d) done[d] = (done[d]||0) + 1;
    });
    const out = [];
    for (let i=5; i>=0; i--) {
      const dt = new Date(my, mm-1-i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}`;
      out.push({ l: THMON[dt.getMonth()], a: recv[key]||0, b: done[key]||0 });
    }
    return out;
  }, [cases]);
  const slaR=cases.filter(c=>c.sla==="r"&&c.status!=="closed").length;
  const slaA=cases.filter(c=>c.sla==="a"&&c.status!=="closed").length;
  const slaG=cases.filter(c=>c.sla==="g").length;

  return (
    <div className="fade-in">
      <PageHead title={"ภาพรวมการดำเนินงาน — " + officeName()} sub="ภาพรวมผลการปฏิบัติงานของLegal Affairs Group ประจำปีงบประมาณ 2568">
        <button className="btn btn-outline" onClick={()=>setView && setView("reports")}><Icon name="chart" style={{width:16,height:16}}/> รายงานข้อมูลสถิติ</button>
      </PageHead>

      <div className="grid" style={{gridTemplateColumns:"repeat(4,1fr)",marginBottom:22}}>
        <StatCard ic="layers" lbl="subjectรับเข้าทั้งหมด" num={total} sub="ปีงบประมาณ 2568" tone="maroon"/>
        <StatCard ic="shieldCheck" lbl="ดำเนินการตามกำหนด" num={compliance+"%"} sub={`${onTime} จาก ${total} subject`} tone="ok"/>
        <StatCard ic="clock" lbl="subjectคงค้าง" num={pending} sub="In progress" tone="info"/>
        <StatCard ic="alert" lbl="เกินกำหนด" num={overdue} sub="ต้องกำกับติดตาม" tone="danger"/>
      </div>

      <div className="grid dash-row" style={{gridTemplateColumns:"1.75fr 1fr",marginBottom:18}}>
        <div className="card card-pad dash-col">
          <div className="between" style={{marginBottom:18}}>
            <h3 style={{fontSize:16}}>subjectรับเข้าและfinishรายเดือน</h3>
            <div className="vcenter" style={{gap:14}}>
              <span className="vcenter tiny"><span className="sw" style={{width:11,height:11,borderRadius:3,background:"var(--maroon)",display:"inline-block"}}></span> รับเข้า</span>
              <span className="vcenter tiny"><span className="sw" style={{width:11,height:11,borderRadius:3,background:"var(--gold)",display:"inline-block"}}></span> finish</span>
            </div>
          </div>
          <div style={{flex:1,display:"flex",alignItems:"flex-end"}}><div style={{width:"100%"}}><GroupedBars data={monthly} height={210}/></div></div>
        </div>
        <div className="card card-pad dash-col">
          <h3 style={{fontSize:16,marginBottom:18}}>สัดส่วนตามสายงาน</h3>
          <div style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center"}}>
            <Donut total={total} label="subject" segments={[
              {l:"ด้านวินัย",v:cases.filter(c=>c.track==="discipline").length,c:"var(--maroon)"},
              {l:"ด้านกฎหมาย",v:cases.filter(c=>c.track==="legal").length,c:"var(--gold)"},
            ]}/>
          </div>
        </div>
      </div>

      <div className="grid dash-row" style={{gridTemplateColumns:"1fr 1.5fr",marginBottom:18}}>
        <div className="card card-pad dash-col">
          <h3 style={{fontSize:16,marginBottom:16}}>สถานะกำหนดเวลา (SLA)</h3>
          <div style={{display:"flex",flexDirection:"column",gap:14}}>
            {[["ตามกำหนด",slaG,"var(--sla-g)"],["ใกล้ครบกำหนด",slaA,"var(--sla-a)"],["เกินกำหนด",slaR,"var(--sla-r)"]].map(([l,v,c])=>(
              <div key={l}>
                <div className="between" style={{marginBottom:6}}><span className="sla" style={{color:c}}>{l}</span><b className="tnum">{v} subject</b></div>
                <div className="progress" style={{height:9}}><i style={{width:(v/total*100)+"%",background:c}}></i></div>
              </div>
            ))}
          </div>
          <div style={{flex:1,minHeight:18}}></div>
          <hr className="hr" style={{margin:"0 0 16px"}}/>
          <div className="notice notice-ok" style={{margin:0}}><Icon name="trend"/><div>อัตราการดำเนินการตามกำหนดอยู่ที่ <b>{compliance}%</b> สูงกว่าค่าเป้าหมาย 80%</div></div>
        </div>

        <div className="card dash-col">
          <div className="card-h"><h3>ภาระงานแยกตามกลุ่มงาน</h3><button className="btn btn-ghost btn-sm" onClick={()=>setView("cases")}>ดูสำนวน <Icon name="chevR" style={{width:14,height:14}}/></button></div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>กลุ่มงาน</th><th>รับเข้า</th><th>ดำเนินการ</th><th>finish</th><th>ตามกำหนด</th></tr></thead>
              <tbody>
                {[["discipline","กลุ่มงานวินัย"],["legal","กลุ่มงานกฎหมายและระเบียบ"]].map(([t,name])=>{
                  const g=cases.filter(c=>c.track===t);
                  const gc=g.filter(c=>c.status==="closed").length;
                  const gd=g.filter(c=>c.status!=="closed").length;
                  const gg=g.filter(c=>c.sla==="g").length;
                  return (<tr key={t} style={{cursor:"default"}}>
                    <td style={{fontWeight:600}}>{name}</td>
                    <td className="tnum">{g.length}</td>
                    <td className="tnum">{gd}</td>
                    <td className="tnum">{gc}</td>
                    <td><span className="badge badge-ok">{g.length ? Math.round(gg/g.length*100) : 0}%</span></td>
                  </tr>);
                })}
              </tbody>
            </table>
          </div>
          <div className="card-pad" style={{paddingTop:16,marginTop:"auto"}}>
            <div className="notice notice-info" style={{margin:0}}><Icon name="info"/><div>Legal Affairs Groupประกอบด้วยกลุ่มงานวินัย และกลุ่มงานกฎหมายและระเบียบ มีนิติกรรับผิดชอบ {(officers||[]).length} คน</div></div>
          </div>
        </div>
      </div>

      {(window.__INITIAL_USER__ || {}).role === "admin" && <DiskUsageCard wide/>}
    </div>
  );
}

Object.assign(window, { GroupedBars, Donut, DiskUsageCard, DiskTrend, fmtBytes, DirLegalDashboard, DirAdminDashboard });
