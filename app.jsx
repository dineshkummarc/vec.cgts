/* ============================================================
   app.jsx — Login, โครงแอดมิน, theme, mount
   ============================================================ */

/* ---------------- Theme ---------------- */
function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem("ovec-theme") || "system");
  useEffect(() => {
    localStorage.setItem("ovec-theme", theme);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (mq.matches ? "dark" : "light") : theme;
      document.documentElement.setAttribute("data-theme", resolved);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  return [theme, setTheme];
}

/* ---------------- บังคับเปลี่ยนpasswordเมื่อเข้าใช้ครั้งแรก ---------------- */
function ForceChangePassword({ user, onDone, onLogout }) {
  const [curPass, setCurPass]   = useState("");
  const [newPass, setNewPass]   = useState("");
  const [confirm, setConfirm]   = useState("");
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [err, setErr]           = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    if (newPass.length < 8)   { setErr("passwordใหม่ต้องมีอย่างน้อย 8 ตัวอักษร"); return; }
    if (newPass !== confirm)  { setErr("ยืนยันpasswordใหม่ไม่ตรงกัน"); return; }
    if (newPass === curPass)  { setErr("passwordใหม่ต้องไม่ซ้ำกับpasswordเดิม"); return; }
    setSaving(true);
    try {
      await api.updateProfile({ current_password: curPass, new_password: newPass });
      onDone();
    } catch (e2) { setErr(e2.message || "เปลี่ยนpasswordไม่สำเร็จ"); }
    setSaving(false);
  };

  const logout = async () => { try { await api.logout(); } catch (e) {} onLogout(); };

  return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",padding:24,background:"var(--bg)"}}>
      <form onSubmit={submit} className="card" style={{width:"100%",maxWidth:420,padding:"28px 28px 24px",display:"flex",flexDirection:"column",gap:14}}>
        <div className="vcenter" style={{gap:10}}>
          <Icon name="lock" style={{width:22,height:22,color:"var(--maroon)"}}/>
          <h2 style={{fontSize:19,margin:0}}>กรุณาตั้งpasswordใหม่</h2>
        </div>
        <div className="sm muted">
          สวัสดี <b style={{color:"var(--ink)"}}>{user.display_name}</b> — บัญชีนี้ใช้passwordเริ่มต้น
          กรุณาเปลี่ยนpasswordก่อนเข้าใช้งานระบบ
        </div>
        {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
        <label className="lbl">passwordปัจจุบัน (รหัสเริ่มต้น)
          <input className="input" type="password" value={curPass} onChange={e=>setCurPass(e.target.value)} autoComplete="current-password" required autoFocus/>
        </label>
        <label className="lbl">passwordใหม่ (อย่างน้อย 8 ตัวอักษร)
          <input className="input" type={showPass ? "text" : "password"} value={newPass} onChange={e=>setNewPass(e.target.value)} autoComplete="new-password" required/>
        </label>
        <label className="lbl">ยืนยันpasswordใหม่
          <input className="input" type={showPass ? "text" : "password"} value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="new-password" required/>
        </label>
        <label className="vcenter sm" style={{gap:6,cursor:"pointer"}}>
          <input type="checkbox" checked={showPass} onChange={e=>setShowPass(e.target.checked)}/> แสดงpassword
        </label>
        <div className="vcenter between" style={{marginTop:6}}>
          <button type="button" className="btn btn-outline" onClick={logout}>ออกจากระบบ</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "กำลังบันทึก…" : "เปลี่ยนpassword"}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- ความปลอดภัยบัญชี: 2FA + อุปกรณ์ที่เข้าสู่ระบบ ---------------- */
function SessionList({ sessions, onRevoke, busyId }) {
  if (!sessions.length) return <div className="faint sm">ไม่มีเซสชันที่ใช้งานอยู่</div>;
  return (
    <div style={{display:"flex",flexDirection:"column",gap:8}}>
      {sessions.map(s => (
        <div key={s.id} className="vcenter between" style={{gap:10,padding:"10px 12px",border:"1px solid var(--line)",borderRadius:8,background:s.current?"var(--surface-2)":"transparent"}}>
          <div className="vcenter" style={{gap:10,minWidth:0}}>
            <Icon name="monitor" style={{width:18,height:18,color:"var(--ink-3)",flexShrink:0}}/>
            <div style={{minWidth:0}}>
              <div className="sm" style={{fontWeight:600}}>{describeUA(s.user_agent)}
                {s.current && <span className="badge badge-ok" style={{marginLeft:8}}>เครื่องนี้</span>}</div>
              <div className="tiny faint">IP {s.ip || "—"} · เข้าสู่ระบบ {s.created_at} · ใช้งานล่าสุด {s.last_seen}</div>
            </div>
          </div>
          {!s.current && onRevoke && (
            <button className="btn btn-outline btn-sm" disabled={busyId === s.id} onClick={() => onRevoke(s)}>ออกจากระบบ</button>
          )}
        </div>
      ))}
    </div>
  );
}

function RecoveryCodesBox({ codes }) {
  const text = codes.join("\n");
  return (
    <div className="notice notice-warn" style={{flexDirection:"column",gap:8}}>
      <div><b>รหัสสำรอง</b> — ใช้แทนรหัสจากแอปได้รหัสละ 1 ครั้ง เมื่อไม่มีโทรศัพท์ เก็บไว้ในที่ปลอดภัย (แสดงครั้งเดียว)</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6,fontFamily:"monospace",fontSize:15,fontWeight:600,color:"var(--ink)"}}>
        {codes.map(c => <div key={c}>{c}</div>)}
      </div>
      <div><button type="button" className="btn btn-outline btn-sm" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(text); }}>
        <Icon name="clipboard" style={{width:14,height:14}}/> คัดลอก</button></div>
    </div>
  );
}

/* แอป Authenticator ที่แนะนำ — โลโก้วาดเป็น SVG ในไฟล์ (ไม่โหลดรูปจากภายนอก) */
const AUTH_APPS = [
  {
    key: "google", name: "Google Authenticator",
    android: "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2",
    ios: "https://apps.apple.com/app/google-authenticator/id388497605",
    logo: (
      <svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">
        <rect width="48" height="48" rx="11" fill="#fff" stroke="#e3e3e3"/>
        <g strokeWidth="6.5" strokeLinecap="round">
          <line x1="24" y1="24" x2="24" y2="10" stroke="#4285F4"/>
          <line x1="24" y1="24" x2="36.1" y2="17" stroke="#EA4335"/>
          <line x1="24" y1="24" x2="36.1" y2="31" stroke="#FBBC04"/>
          <line x1="24" y1="24" x2="24" y2="38" stroke="#34A853"/>
          <line x1="24" y1="24" x2="11.9" y2="31" stroke="#4285F4"/>
          <line x1="24" y1="24" x2="11.9" y2="17" stroke="#EA4335"/>
        </g>
        <circle cx="24" cy="24" r="3.6" fill="#fff"/>
      </svg>
    ),
  },
  {
    key: "microsoft", name: "Microsoft Authenticator",
    android: "https://play.google.com/store/apps/details?id=com.azure.authenticator",
    ios: "https://apps.apple.com/app/microsoft-authenticator/id983156458",
    logo: (
      <svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">
        <defs><linearGradient id="msAuthG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2AA0F2"/><stop offset="1" stopColor="#0A5FC4"/></linearGradient></defs>
        <rect width="48" height="48" rx="11" fill="url(#msAuthG)"/>
        <path d="M17 21v-4a7 7 0 0 1 14 0v4" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round"/>
        <rect x="13" y="21" width="22" height="16" rx="3.5" fill="#fff"/>
        <circle cx="24" cy="27.5" r="2.6" fill="#0A5FC4"/>
        <path d="M24 29.5v3.6" stroke="#0A5FC4" strokeWidth="2.4" strokeLinecap="round"/>
      </svg>
    ),
  },
];

function AuthAppLinks() {
  const [qr, setQr] = useState(null);   // {key, label, svg}
  const showQr = async (app, store) => {
    const k = app.key + store;
    if (qr && qr.key === k) { setQr(null); return; }
    try {
      const qrcode = await loadQrLib();
      const q = qrcode(0, "M"); q.addData(app[store]); q.make();
      setQr({ key: k, label: `${app.name} · ${store === "ios" ? "App Store" : "Google Play"}`,
              svg: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) });
    } catch (e) { window.open(app[store], "_blank", "noopener"); }
  };
  return (
    <div style={{border:"1px solid var(--line)",borderRadius:10,padding:"10px 12px",marginBottom:12,background:"var(--surface-2, transparent)"}}>
      <div className="tiny muted" style={{marginBottom:8}}>ยังไม่มีแอป? ติดตั้งบนโทรศัพท์ได้ฟรี — กดปุ่มร้านค้า หรือกด <b>QR</b> แล้วสแกนด้วยกล้องโทรศัพท์</div>
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {AUTH_APPS.map(app => (
          <div key={app.key} className="vcenter" style={{gap:10,flexWrap:"wrap"}}>
            {app.logo}
            <div className="sm" style={{fontWeight:600,flex:"1 1 170px"}}>{app.name}</div>
            <div className="vcenter" style={{gap:6,flexWrap:"wrap"}}>
              {[["android","Google Play"],["ios","App Store"]].map(([store, label]) => (
                <span key={store} className="vcenter" style={{gap:0}}>
                  <a className="btn btn-outline btn-sm" href={app[store]} target="_blank" rel="noopener noreferrer"
                     style={{borderTopRightRadius:0,borderBottomRightRadius:0}}>{label}</a>
                  <button type="button" className={"btn btn-sm " + (qr && qr.key === app.key + store ? "btn-primary" : "btn-outline")}
                    style={{borderTopLeftRadius:0,borderBottomLeftRadius:0,marginLeft:-1,padding:"0 8px"}}
                    title={`QR สำหรับติดตั้งจาก ${label}`} onClick={() => showQr(app, store)}>QR</button>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      {qr && (
        <div className="vcenter fade-in" style={{gap:12,marginTop:10}}>
          <div style={{width:120,height:120,background:"#fff",borderRadius:8,border:"1px solid var(--line)",padding:4,flexShrink:0}}
               dangerouslySetInnerHTML={{ __html: qr.svg }}/>
          <div className="tiny muted">สแกนด้วยกล้องโทรศัพท์เพื่อเปิดหน้าติดตั้ง<br/><b>{qr.label}</b></div>
        </div>
      )}
    </div>
  );
}

function AccountSecurityModal({ user, onClose }) {
  const [st, setSt]         = useState(null);
  const [err, setErr]       = useState("");
  const [msg, setMsg]       = useState("");
  const [busy, setBusy]     = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [mode, setMode]     = useState(null);   // null | 'setup' | 'disable' | 'regen'
  const [password, setPassword] = useState("");
  const [code, setCode]     = useState("");
  const [setup, setSetup]   = useState(null);   // {secret, uri, svg}
  const [codes, setCodes]   = useState(null);
  const impersonating = !!user.is_impersonating;

  const load = () => api.securityStatus().then(setSt).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);

  const reset = () => { setMode(null); setPassword(""); setCode(""); setSetup(null); setErr(""); };
  const run = async (fn) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(e.message || "เกิดข้อผิดพลาด"); }
    setBusy(false);
  };

  const startSetup = () => run(async () => {
    const r = await api.securityPost("2fa_setup", { password });
    let svg = "";
    try {
      const qrcode = await loadQrLib();
      const q = qrcode(0, "M"); q.addData(r.uri); q.make();
      svg = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    } catch (e) { /* แสดงรหัสให้กรอกเองแทน */ }
    setSetup({ ...r, svg }); setPassword("");
  });
  const confirmSetup = () => run(async () => {
    const r = await api.securityPost("2fa_enable", { code });
    setCodes(r.recovery_codes); reset(); setMsg("เปิดใช้การยืนยันตัวตน 2 ขั้นตอนแล้ว — อุปกรณ์อื่นถูกออกจากระบบ"); load();
  });
  const setLimit = (v) => run(async () => {
    const r = await api.securityPost("max_sessions", { value: v === "" ? null : Number(v) });
    setSt(x => ({ ...x, max_sessions: r.max_sessions, sessions: r.sessions }));
    setMsg(r.revoked ? `บันทึกแล้ว — ออกจากระบบ ${r.revoked} อุปกรณ์ที่เกินจำนวน` : "บันทึกจำนวนอุปกรณ์สูงสุดแล้ว");
  });
  const disable2fa = () => run(async () => {
    await api.securityPost("2fa_disable", { password, code });
    reset(); setCodes(null); setMsg("ปิดการยืนยันตัวตน 2 ขั้นตอนแล้ว"); load();
  });
  const regen = () => run(async () => {
    const r = await api.securityPost("2fa_recovery", { code });
    setCodes(r.recovery_codes); reset(); load();
  });
  const revoke = async (s) => {
    setBusyId(s.id);
    await run(async () => { const r = await api.securityPost("revoke", { id: s.id }); setSt(x => ({ ...x, sessions: r.sessions })); });
    setBusyId(null);
  };
  const revokeOthers = () => {
    if (!confirm("ออกจากระบบทุกอุปกรณ์ ยกเว้นเครื่องนี้?")) return;
    run(async () => { const r = await api.securityPost("revoke_others"); setSt(x => ({ ...x, sessions: r.sessions })); setMsg(`ออกจากระบบ ${r.revoked} อุปกรณ์แล้ว`); });
  };

  const others = st ? st.sessions.filter(s => !s.current).length : 0;

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:620}} onClick={e => e.stopPropagation()}>
        <div className="modal-h">
          <div className="vcenter"><Icon name="shieldCheck" style={{width:20,height:20,color:"var(--maroon)"}}/><h3 style={{fontSize:17}}>ความปลอดภัยบัญชี</h3></div>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:"flex",flexDirection:"column",gap:18}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          {msg && <div className="notice notice-ok"><Icon name="checkCircle"/><div>{msg}</div></div>}
          {impersonating && <div className="notice notice-warn"><Icon name="alert"/><div>กำลังสวมสิทธิ์ — ดูได้อย่างเดียว ไม่สามารถเปลี่ยนการตั้งค่าความปลอดภัยของบัญชีนี้</div></div>}
          {!st && !err && <SkeletonRows rows={4}/>}

          {st && <>
            {/* ---- 2FA ---- */}
            <section>
              <div className="vcenter between" style={{marginBottom:8}}>
                <h4 style={{fontSize:15,margin:0}}>ยืนยันตัวตน 2 ขั้นตอน (2FA)</h4>
                {st.totp_enabled ? <span className="badge badge-ok">เปิดใช้งาน</span> : <span className="badge">ปิดอยู่</span>}
              </div>
              <div className="sm muted" style={{marginBottom:10}}>
                ใช้แอป Google Authenticator, Microsoft Authenticator หรือแอปที่รองรับ TOTP สร้างรหัส 6 หลักเพื่อยืนยันทุกครั้งที่เข้าสู่ระบบ
              </div>
              {st.supported && !st.totp_enabled && !impersonating && <AuthAppLinks/>}
              {!st.supported && <div className="notice notice-warn"><Icon name="alert"/><div>ฐานข้อมูลยังไม่รองรับ 2FA — ผู้ดูแลระบบต้องอัปเดตโครงสร้างฐานข้อมูลที่หน้า "ตั้งค่าระบบ"</div></div>}

              {codes && <RecoveryCodesBox codes={codes}/>}

              {st.supported && !impersonating && !st.totp_enabled && !mode && (
                <button className="btn btn-primary" onClick={() => { reset(); setMode("setup"); }}>
                  <Icon name="lock" style={{width:15,height:15}}/> เปิดใช้ 2FA
                </button>
              )}

              {mode === "setup" && !setup && (
                <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}>
                  <input className="input" type="password" style={{flex:"1 1 220px"}} placeholder="ยืนยันด้วยpasswordปัจจุบัน" value={password}
                    onChange={e => setPassword(e.target.value)} autoComplete="current-password" autoFocus/>
                  <button className="btn btn-primary" disabled={busy || !password} onClick={startSetup}>ถัดไป</button>
                  <button className="btn btn-ghost" onClick={reset}>ยกเลิก</button>
                </div>
              )}

              {mode === "setup" && setup && (
                <div style={{display:"flex",gap:18,flexWrap:"wrap",alignItems:"flex-start"}}>
                  {setup.svg
                    ? <div style={{width:180,height:180,background:"#fff",borderRadius:8,border:"1px solid var(--line)",padding:6,flexShrink:0}}
                        dangerouslySetInnerHTML={{ __html: setup.svg }}/>
                    : <div className="tiny muted" style={{width:180,padding:12,border:"1px dashed var(--line)",borderRadius:8}}>สร้าง QR ไม่ได้ — กรอกรหัสด้านขวาในแอปแทน</div>}
                  <div style={{flex:"1 1 260px",display:"flex",flexDirection:"column",gap:10}}>
                    <div className="sm">1. เปิดแอป Authenticator แล้วสแกน QR code</div>
                    <div className="tiny muted">หรือกรอกรหัสนี้เอง (ประเภท: ตามเวลา)<br/>
                      <code style={{fontSize:13,wordBreak:"break-all",userSelect:"all"}}>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code></div>
                    <div className="sm">2. กรอกรหัส 6 หลักที่แอปแสดง</div>
                    <div className="vcenter" style={{gap:8}}>
                      <input className="input tnum" style={{width:140,fontSize:18,letterSpacing:4,textAlign:"center"}} inputMode="numeric" maxLength={6}
                        value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" autoFocus/>
                      <button className="btn btn-primary" disabled={busy || code.length !== 6} onClick={confirmSetup}>ยืนยันและเปิดใช้</button>
                    </div>
                    <div><button className="btn btn-ghost btn-sm" onClick={reset}>ยกเลิก</button></div>
                  </div>
                </div>
              )}

              {st.totp_enabled && !impersonating && !mode && (
                <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}>
                  <span className="sm muted">รหัสสำรองเหลือ {st.recovery_left} รหัส</span>
                  <button className="btn btn-outline btn-sm" onClick={() => { reset(); setMode("regen"); }}>สร้างรหัสสำรองใหม่</button>
                  <button className="btn btn-outline btn-sm" style={{color:"var(--danger)"}} onClick={() => { reset(); setMode("disable"); }}>ปิด 2FA</button>
                </div>
              )}
              {(mode === "disable" || mode === "regen") && (
                <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}>
                  {mode === "disable" && <input className="input" type="password" style={{flex:"1 1 180px"}} placeholder="passwordปัจจุบัน" value={password}
                    onChange={e => setPassword(e.target.value)} autoComplete="current-password"/>}
                  <input className="input tnum" style={{width:130,letterSpacing:3,textAlign:"center"}} inputMode="numeric" maxLength={6} placeholder="รหัส 6 หลัก"
                    value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))}/>
                  <button className="btn btn-primary" disabled={busy || code.length !== 6 || (mode === "disable" && !password)}
                    onClick={mode === "disable" ? disable2fa : regen}>{mode === "disable" ? "ปิด 2FA" : "สร้างรหัสใหม่"}</button>
                  <button className="btn btn-ghost" onClick={reset}>ยกเลิก</button>
                </div>
              )}
            </section>

            {/* ---- อุปกรณ์ ---- */}
            <section>
              <div className="vcenter between" style={{marginBottom:8}}>
                <h4 style={{fontSize:15,margin:0}}>อุปกรณ์ที่เข้าสู่ระบบ</h4>
                {others > 0 && !impersonating && <button className="btn btn-outline btn-sm" disabled={busy} onClick={revokeOthers}>ออกจากระบบอุปกรณ์อื่นทั้งหมด</button>}
              </div>
              <div className="sm muted" style={{marginBottom:10}}>หากพบอุปกรณ์ที่ไม่รู้จัก ให้กด "ออกจากระบบ" แล้วเปลี่ยนpasswordทันที</div>
              <SessionList sessions={st.sessions} onRevoke={impersonating ? null : revoke} busyId={busyId}/>
              {st.max_sessions && (
                <div className="vcenter" style={{gap:10,marginTop:12,flexWrap:"wrap"}}>
                  <label className="sm" style={{fontWeight:600}}>ลงชื่อเข้าใช้พร้อมกันได้สูงสุด</label>
                  <select className="input" style={{width:"auto"}} disabled={busy || impersonating}
                    value={st.max_sessions.own == null ? "" : String(Math.min(st.max_sessions.own, st.max_sessions.system))}
                    onChange={e => setLimit(e.target.value)}>
                    <option value="">ตามค่าระบบ ({st.max_sessions.system} อุปกรณ์)</option>
                    {Array.from({ length: st.max_sessions.system }, (_, i) => i + 1).map(n =>
                      <option key={n} value={String(n)}>{n} อุปกรณ์</option>)}
                  </select>
                  <span className="tiny faint">เมื่อเข้าสู่ระบบเกินจำนวน อุปกรณ์ที่ไม่ได้ใช้งานนานที่สุดจะถูกออกจากระบบอัตโนมัติ · ผู้ดูแลระบบกำหนดไว้ไม่เกิน {st.max_sessions.system} อุปกรณ์</span>
                </div>
              )}
            </section>
          </>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Login ---------------- */
function AdminLogin({ go, onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");
  const [need2fa,  setNeed2fa]  = useState(false);
  const [otp,      setOtp]      = useState("");
  const [useRecovery, setUseRecovery] = useState(false);

  const doLogin = async (e) => {
    e && e.preventDefault();
    setLoading(true); setError("");
    try {
      const user = await api.login(username, password);
      if (user && user.require_2fa) { setNeed2fa(true); setOtp(""); setPassword(""); return; }
      onLogin(user);
    } catch(err) {
      setError(err.message || "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  };

  const doVerify = async (e) => {
    e && e.preventDefault();
    setLoading(true); setError("");
    try {
      const user = await api.verify2fa(otp);
      onLogin(user);
    } catch(err) {
      setError(err.message || "ยืนยันตัวตนไม่สำเร็จ");
      if (err.status === 401 || err.status === 429) { setNeed2fa(false); setOtp(""); }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{minHeight:"100vh",display:"grid",gridTemplateColumns:"1fr 1fr"}}>
      <div data-on-dark style={{background:"linear-gradient(160deg,var(--maroon-700),var(--maroon) 60%,var(--maroon-600))",color:"#fff",padding:"56px 60px",display:"flex",flexDirection:"column",justifyContent:"space-between",position:"relative",overflow:"hidden"}}>
        <img src="assets/ovec-logo.svg" style={{position:"absolute",right:-80,bottom:-80,width:380,opacity:.08,filter:"brightness(3) saturate(0)"}} alt=""/>
        <div className="vcenter" style={{gap:13,position:"relative"}}>
          <img src="assets/ovec-logo.svg" style={{width:52,height:52}} alt=""/>
          <div><div style={{fontWeight:700,fontSize:15}}>Office of the Vocational Education Commission</div><div style={{fontSize:12,opacity:.85}}>Office of Vocational Education Commission</div></div>
        </div>
        <div style={{position:"relative"}}>
          <h1 style={{fontSize:32,fontWeight:700,letterSpacing:"-.02em"}}>Legal Affairs Management System</h1>
          <p style={{opacity:.9,marginTop:14,lineHeight:1.7,maxWidth:380}}>สำหรับเจ้าหน้าที่Legal Affairs Groupและผู้บริหาร ในการรับsubject คัดกรอง สอบสวน และติดตามผลการดำเนินงานอย่างปลอดภัยและตรวจสอบได้</p>
          <div className="vcenter" style={{gap:18,marginTop:26,flexWrap:"wrap"}}>
            <span className="vcenter tiny" style={{gap:7,opacity:.9}}><Icon name="shieldCheck" style={{width:16,height:16}}/> RBAC + Audit</span>
            <span className="vcenter tiny" style={{gap:7,opacity:.9}}><Icon name="lock" style={{width:16,height:16}}/> Session + bcrypt</span>
            <span className="vcenter tiny" style={{gap:7,opacity:.9}}><Icon name="clock" style={{width:16,height:16}}/> Monitor SLA</span>
          </div>
        </div>
        <div className="tiny" style={{opacity:.7,position:"relative"}}>© {(new Date().getFullYear()+543)} Vocational Education Commission · PHP 8 + MariaDB 10</div>
      </div>

      <div style={{display:"grid",placeItems:"center",padding:30}}>
        {need2fa ? (
        <form style={{width:"100%",maxWidth:380}} onSubmit={doVerify}>
          <h2 style={{fontSize:24}}>ยืนยันตัวตน 2 ขั้นตอน</h2>
          <p className="muted" style={{marginTop:6,marginBottom:26}}>
            {useRecovery ? "กรอกรหัสสำรอง 8 ตัว (เช่น abcd-2345)" : "กรอกรหัส 6 หลักจากแอป Authenticator ในโทรศัพท์"}
          </p>
          {error && <div className="notice notice-warn" style={{marginBottom:16}}><Icon name="alert"/><div>{error}</div></div>}
          <div className="grid" style={{gap:14}}>
            <input className="input tnum" autoFocus autoComplete="one-time-code" lang="en"
              inputMode={useRecovery ? "text" : "numeric"} maxLength={useRecovery ? 9 : 6}
              style={{fontSize:22,letterSpacing:useRecovery ? 2 : 8,textAlign:"center"}}
              placeholder={useRecovery ? "xxxx-xxxx" : "000000"} value={otp}
              onChange={e => setOtp(useRecovery ? e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") : e.target.value.replace(/\D/g, ""))}/>
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading || (useRecovery ? otp.replace("-","").length !== 8 : otp.length !== 6)}>
              {loading ? <LoadingSpinner/> : <><Icon name="shieldCheck" style={{width:16,height:16}}/> ยืนยัน</>}
            </button>
          </div>
          <button type="button" className="btn btn-ghost btn-block" style={{marginTop:12}} onClick={() => { setUseRecovery(v => !v); setOtp(""); setError(""); }}>
            {useRecovery ? "ใช้รหัสจากแอปแทน" : "ไม่มีโทรศัพท์? ใช้รหัสสำรอง"}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => { setNeed2fa(false); setOtp(""); setError(""); }}>
            <Icon name="chevL" style={{width:16,height:16}}/> กลับไปหน้าเข้าสู่ระบบ
          </button>
        </form>
        ) : (
        <form style={{width:"100%",maxWidth:380}} onSubmit={doLogin}>
          <h2 style={{fontSize:24}}>Staff Login</h2>
          <p className="muted" style={{marginTop:6,marginBottom:26}}>Verify your identity using an organizational account</p>
          {error && <div className="notice notice-warn" style={{marginBottom:16}}><Icon name="alert"/><div>{error}</div></div>}
          <div className="grid" style={{gap:14}}>
            <div className="field">
              <label>Username</label>
              <input className="input" value={username} onChange={e=>setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, ""))} autoComplete="username" inputMode="email" lang="en"/>
            </div>
            <div className="field">
              <label>password</label>
              <div style={{position:"relative"}}>
                <input className="input" style={{paddingRight:40}} type={showPass ? "text" : "password"} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/>
                <button type="button" onClick={()=>setShowPass(v=>!v)} aria-label={showPass ? "ซ่อนpassword" : "แสดงpassword"}
                  style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",padding:4,display:"flex",color:"var(--ink-3)"}}>
                  <Icon name={showPass ? "eyeOff" : "eye"} style={{width:18,height:18}}/>
                </button>
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
              {loading ? <LoadingSpinner/> : <><Icon name="lock" style={{width:16,height:16}}/> เข้าสู่ระบบ</>}
            </button>
          </div>
          <button type="button" className="btn btn-ghost btn-block" style={{marginTop:16}} onClick={()=>go("home")}><Icon name="chevL" style={{width:16,height:16}}/> Return to the People's Page</button>
        </form>
        )}
      </div>
    </div>
  );
}

/* ---------------- Admin shell ---------------- */

function canManageUsers(user) {
  return user?.role === 'admin' || isDirLegal(user?.role) || !!user?.can_manage_users;
}

/* เมนู "หนังสือเวียน" ให้ทุกบทบาท — แทรกถัดจากเมนูแรก (แดชบอร์ด/ภาพรวม) */
function navFor(role, counts, user) {
  const list = navForRole(role, counts, user).slice();
  list.splice(1, 0, {v:"circulars", ic:"send", l:"หนังสือเวียน", count:counts.circularsUnread});
  /* เมนู "subjectที่ผ่านมือฉัน" ให้บุคลากรทุกบทบาท — to จากเมนูหนังสือเวียน */
  list.splice(2, 0, {v:"my-history", ic:"clock", l:"subjectที่ผ่านมือฉัน"});
  /* เอกสารรอลงนาม (ทดลอง) — แสดงเฉพาะเมื่อมีเอกสารถึงลำดับลงนาม หรือกำลังเปิดหน้านี้อยู่ */
  if (counts.signQueue > 0 || counts.signQueueOpen) list.splice(3, 0, {v:"sign-queue", ic:"stamp", l:"เอกสารรอลงนาม", count:counts.signQueue});
  /* ผู้ที่ได้รับสิทธิ์จัดการผู้ใช้ (can_manage_users) ต้องเห็นเมนูนี้ทุกบทบาท — เพิ่มให้ถ้าเมนูของบทบาทยังไม่มี */
  if (canManageUsers(user) && !list.some(n => n.v === "users")) {
    const gi = list.findIndex(n => n.sec === "กลุ่ม");
    const at = gi >= 0 ? gi : list.length;
    const hasSys = list.slice(0, at).some(n => n.sec === "ระบบ");
    list.splice(at, 0, ...(hasSys ? [] : [{sec:"ระบบ"}]), {v:"users", ic:"users", l:"จัดการผู้ใช้"});
  }
  return list;
}

/* เมนูระบบของ Admin — หน้าที่เกี่ยวข้องกันรวมเป็นเมนูเดียว แยกแต่ละหน้าด้วยแท็บ
   (view เดิมยังใช้ได้ทุกตัว เช่น setView("sla") จะเปิดกลุ่ม "ตั้งค่าระบบ" แท็บ SLA) */
const ADMIN_TAB_GROUPS = [
  {key:"people",   ic:"users",       l:"ผู้ใช้และบุคลากร", tabs:[
    {v:"users",        ic:"users",    l:"ผู้ใช้งาน"},
    {v:"officers-mgt", ic:"gavel",    l:"บุคลากร"},
    {v:"groups",       ic:"users",    l:"กลุ่มงาน"},
    {v:"roles",        ic:"flag",     l:"ชื่อบทบาท"},
  ]},
  {key:"refdata",  ic:"building",    l:"ข้อมูลอ้างอิง", tabs:[
    {v:"agencies",     ic:"inbox",    l:"หน่วยงานที่ส่งsubject"},
    {v:"ext-agencies", ic:"send",     l:"หน่วยงานภายนอก"},
    {v:"lookup",       ic:"filter",   l:"รายการอ้างอิง"},
  ]},
  {key:"settings", ic:"settings",    l:"ตั้งค่าระบบ", tabs:[
    {v:"system",          ic:"home",        l:"ทั่วไป"},
    {v:"system-security", ic:"shieldCheck", l:"ความปลอดภัย"},
    {v:"system-upload",   ic:"upload",      l:"ไฟล์อัปโหลด"},
    {v:"system-case",     ic:"hash",        l:"รหัสสำนวน / เลขรับ"},
    {v:"sla",             ic:"clock",       l:"กำหนดเวลา (SLA)"},
    {v:"system-database", ic:"database",    l:"ฐานข้อมูล"},
    {v:"ai-settings",     ic:"sparkle",     l:"ผู้ช่วย AI"},
    {v:"system-dsig",     ic:"stamp",       l:"ลายเซ็นดิจิทัล"},
  ]},
  {key:"data",     ic:"shieldCheck", l:"ข้อมูลและความปลอดภัย", tabs:[
    {v:"backup",       ic:"download",    l:"สำรองข้อมูล"},
    {v:"audit-log",    ic:"shieldCheck", l:"บันทึกการใช้งาน"},
    {v:"testdata",     ic:"alert",       l:"ข้อมูลทดสอบ"},
  ]},
];

/* กลุ่มเมนูแบบแท็บของแต่ละบทบาท — tabs ต้องเป็น view ที่บทบาทนั้นเข้าถึงได้เท่านั้น */
function menuGroupsFor(role, counts = {}) {
  if (role === "admin") return ADMIN_TAB_GROUPS;
  if (role === "head_secretary") return [
    {key:"done", ic:"checkCircle", l:"subjectเสร็จ & จัดเก็บ", tabs:[
      {v:"completed", ic:"checkCircle", l:"ดำเนินการเสร็จแล้ว", count:counts.completedQ},
      {v:"archived",  ic:"layers",      l:"ถูกจัดเก็บ"},
    ]},
    {key:"docs", ic:"layers", l:"คลังสำนวน & นำเข้า", tabs:[
      {v:"vault",  ic:"layers",   l:"คลังสำนวน & ไฟล์"},
      {v:"import", ic:"filePlus", l:"นำเข้าsubjectจากเอกสาร"},
    ]},
    {key:"sys", ic:"settings", l:"ตั้งค่าและข้อมูล", tabs:[
      {v:"agencies",     ic:"inbox",       l:"หน่วยงานที่ส่งsubject"},
      {v:"ext-agencies", ic:"send",        l:"หน่วยงานภายนอก"},
      {v:"sla",       ic:"clock",       l:"กำหนดเวลา (SLA)"},
      {v:"backup",    ic:"download",    l:"สำรองข้อมูล"},
      {v:"audit-log", ic:"shieldCheck", l:"บันทึกการใช้งาน"},
    ]},
  ];
  if (isDirLegal(role)) return [
    {key:"dash", ic:"pie", l:"แดชบอร์ด", tabs:[
      {v:"exec",      ic:"pie",   l:"ผู้บริหาร"},
      {v:"dashboard", ic:"gavel", l:"ภาพรวมกลุ่ม"},
    ]},
  ];
  return [];
}
const tabGroupOf = (role, counts, view) => menuGroupsFor(role, counts).find(g => g.tabs.some(t => t.v === view));
/** รายการเมนูด้านข้างของกลุ่ม — ตัวเลขแจ้งเตือนรวมจากทุกแท็บในกลุ่ม */
const navGroup = (g) => ({v:g.tabs[0].v, ic:g.ic, l:g.l, group:g.key, count:g.tabs.reduce((a,t) => a + (t.count || 0), 0) || undefined});

function navForRole(role, counts, user) {
  const G = Object.fromEntries(menuGroupsFor(role, counts).map(g => [g.key, navGroup(g)]));
  if (role === "admin") return [
    {v:"dashboard", ic:"pie",         l:"ภาพรวม"},
    {v:"cases",     ic:"inbox",       l:"หนังสือเข้าทั้งหมด"},
    {v:"calendar",  ic:"calendar",    l:"ปฏิทินการดำเนินงาน"},
    {v:"reports",   ic:"chart",       l:"รายงาน"},
    {v:"todos",     ic:"checkCircle", l:"รายการที่ต้องทำ"},
    {sec:"ระบบ"},
    ...ADMIN_TAB_GROUPS.map(navGroup),
  ];
  if (role === "officer") return [
    {v:"dashboard", ic:"home",     l:"แดชบอร์ด"},
    {sec:"การดำเนินงาน"},
    {v:"cases",     ic:"inbox",    l:"subjectที่ได้รับมอบหมาย", count:counts.newQ},
    {v:"vault",     ic:"layers",   l:"คลังสำนวน & ไฟล์"},
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    {v:"reports",   ic:"chart",    l:"รายงาน"},
    ...(canManageUsers(user) ? [{sec:"ระบบ"},{v:"users",ic:"users",l:"จัดการผู้ใช้"}] : []),
    ...(user?.leader_of_group ? [{sec:"กลุ่ม"},{v:"my-group",ic:"users",l:"กลุ่มของฉัน"}] : []),
  ];
  if (role === "clerk") return [
    {v:"dashboard", ic:"home",     l:"แดชบอร์ด"},
    {sec:"การดำเนินงาน"},
    {v:"cases",     ic:"inbox",    l:"งานที่ได้รับมอบหมาย", count:counts.newQ},
    {v:"vault",     ic:"layers",   l:"คลังสำนวน & ไฟล์"},
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    ...(user?.leader_of_group ? [{sec:"กลุ่ม"},{v:"my-group",ic:"users",l:"กลุ่มของฉัน"}] : []),
  ];
  if (role === "head_secretary") return [
    {v:"dashboard", ic:"home",     l:"แดชบอร์ด"},
    {sec:"การดำเนินงาน"},
    {v:"cases",     ic:"inbox",    l:"subjectรอเกษียน", count:counts.newQ},
    G.done,
    G.docs,
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    {sec:"ระบบ"},
    G.sys,
    ...(canManageUsers(user) ? [{v:"users", ic:"users", l:"จัดการผู้ใช้"}] : []),
    ...(user?.leader_of_group ? [{sec:"กลุ่ม"},{v:"my-group",ic:"users",l:"กลุ่มของฉัน"}] : []),
  ];
  if (isDirLegal(role)) return [
    G.dash,
    {sec:"การดำเนินงาน"},
    {v:"proposals", ic:"flag",     l:"subjectที่ได้รับมอบหมาย", count:counts.pendingProposals},
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    {v:"reports",   ic:"chart",    l:"รายงานกลุ่ม"},
    {sec:"ระบบ"},
    {v:"users",     ic:"users",    l:"จัดการผู้ใช้"},
    {v:"sla",       ic:"clock",    l:"ตั้งค่า SLA"},
  ];
  // deputy_secretary, secretary
  if (role !== "dir_admin") return [
    {v:"exec",      ic:"pie",      l:"Dashboard ผู้บริหาร"},
    {sec:"การดำเนินงาน"},
    {v:"cases",     ic:"inbox",    l:"หนังสือเข้าทั้งหมด"},
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    {v:"reports",   ic:"chart",    l:"รายงานผู้บริหาร"},
  ];
  // dir_admin
  return [
    {v:"exec",      ic:"pie",      l:"Dashboard ผู้บริหาร"},
    {sec:"การดำเนินงาน"},
    {v:"cases",     ic:"inbox",    l:"หนังสือเข้าทั้งหมด"},
    {v:"proposals", ic:"flag",     l:"subjectรอพิจารณา", count:counts.pendingProposals},
    {v:"calendar",  ic:"calendar", l:"ปฏิทินการดำเนินงาน"},
    {v:"reports",   ic:"chart",    l:"รายงานผู้บริหาร"},
    {sec:"ระบบ"},
    {v:"backup",    ic:"download",  l:"สำรองข้อมูล"},
  ];
}

/* ---------------- Avatar (ภาพ หรือ ตัวย่อ) ---------------- */
function Avatar({ user, size = "md", style }) {
  const url = avatarUrl(user);
  const cls = "avatar" + (size === "sm" ? " avatar-sm" : "");
  if (url) {
    return <img src={url} alt="" className={cls} style={{objectFit:"cover", ...style}}/>;
  }
  return <span className={cls} style={style}>{user.init}</span>;
}

/* ---------------- Profile modal ---------------- */
/* ── หัวหน้าธุรการ: มอบหมายผู้ช่วย/ผู้ทำหน้าที่แทน (1 คน) ── */
function DelegateModal({ roleLabels, onClose }) {
  const [data, setData] = useState(null);
  const [sel, setSel]   = useState("");
  const [q, setQ]       = useState("");
  const [err, setErr]   = useState("");
  const [msg, setMsg]   = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getDelegate().then(d => { setData(d); setSel(d.delegate ? String(d.delegate.id) : ""); })
      .catch(e => setErr(e.message));
  }, []);

  const save = async (uid) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await api.setDelegate(uid === "" ? null : Number(uid));
      setData(d => ({ ...d, delegate: r.delegate }));
      setSel(r.delegate ? String(r.delegate.id) : "");
      setMsg(r.delegate ? `มอบหมาย ${r.delegate.display_name} ทำหน้าที่แทนแล้ว — ระบบแจ้งเตือนผู้ได้รับมอบหมายแล้ว` : "ยกเลิกผู้ทำหน้าที่แทนแล้ว");
    } catch (e) { setErr(e.message || "เกิดข้อผิดพลาด"); }
    setBusy(false);
  };

  const cur = data?.delegate || null;
  const kw = q.trim().toLowerCase();
  const users = (data?.users || []).filter(u => !kw || String(u.id) === sel ||
    [u.display_name, u.group_name, roleLabel(u.role, roleLabels)].some(v => String(v || "").toLowerCase().includes(kw)));
  const changed = sel !== (cur ? String(cur.id) : "");

  return (
    <div className="overlay">
      <div className="modal" style={{maxWidth:520}}>
        <div className="modal-h">
          <h3 className="vcenter" style={{gap:8,margin:0}}><Icon name="users" style={{width:18,height:18}}/> ผู้ช่วย / ผู้ทำหน้าที่แทนหัวหน้าธุรการ</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <div className="modal-b" style={{display:"flex",flexDirection:"column",gap:14}}>
          {err && <div className="notice notice-err"><Icon name="alert"/><div>{err}</div></div>}
          {msg && <div className="notice notice-ok"><Icon name="check"/><div>{msg}</div></div>}
          <div className="notice notice-info"><Icon name="info"/><div className="sm">
            มอบหมายผู้ใช้ได้ <b>1 คน</b> ให้ช่วยหรือทำหน้าที่แทนท่าน ผู้ได้รับมอบหมายจะสลับบทบาทเป็น
            "{roleLabel("head_secretary", roleLabels)}" ได้ที่เมนูผู้ใช้ เพื่อเกษียนหนังสือ เสนอมอบหมายสำนวน เก็บsubject และงานอื่น ๆ ของหัวหน้าธุรการ
            — การดำเนินการทุกครั้งบันทึกในชื่อของผู้ทำหน้าที่แทน
          </div></div>

          {!data ? <SkeletonRows rows={3} pad={0}/> : <>
            <div className="field">
              <label>ผู้ทำหน้าที่แทนปัจจุบัน</label>
              {cur
                ? <div className="vcenter between" style={{gap:8}}>
                    <div><b>{cur.display_name}</b> <span className="faint sm">· {roleLabel(cur.role, roleLabels)}{cur.group_name ? " · " + cur.group_name : ""}</span></div>
                    <button className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>save("")}><Icon name="x" style={{width:14,height:14}}/> ยกเลิกการมอบหมาย</button>
                  </div>
                : <div className="faint sm">— ยังไม่ได้มอบหมาย —</div>}
            </div>
            <div className="field">
              <label>เลือกผู้ทำหน้าที่แทน</label>
              <input className="input" placeholder="ค้นหาชื่อ / กลุ่ม / บทบาท" value={q} onChange={e=>setQ(e.target.value)} style={{marginBottom:6}}/>
              <select className="input" size={8} value={sel} onChange={e=>setSel(e.target.value)} style={{height:"auto"}}>
                {users.map(u => (
                  <option key={u.id} value={String(u.id)}>
                    {u.display_name} — {roleLabel(u.role, roleLabels)}{u.group_name ? " · " + u.group_name : ""}
                  </option>
                ))}
              </select>
              {users.length === 0 && <span className="hint">ไม่พบผู้ใช้ที่ตรงกับคำค้น</span>}
            </div>
          </>}
        </div>
        <div className="modal-f">
          <button className="btn btn-ghost" onClick={onClose}>ปิด</button>
          <button className="btn btn-primary" disabled={busy || !data || !changed || sel === ""} onClick={()=>save(sel)}>
            <Icon name="check" style={{width:15,height:15}}/> {cur ? "เปลี่ยนผู้ทำหน้าที่แทน" : "มอบหมาย"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProfileModal({ user, onSave, onClose }) {
  const [displayName, setDisplayName] = useState(user.display_name || "");
  const [init, setInit] = useState(user.init || "");
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [liveUser, setLiveUser] = useState(user);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);

  const pickAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setErr("ไฟล์ภาพขนาดใหญ่เกิน 2 MB"); return; }
    setAvatarBusy(true); setErr("");
    try {
      const saved = await api.uploadAvatar(file);
      setLiveUser(u => ({ ...u, ...saved }));
      onSave(saved, { silent: true });
    } catch (e) {
      setErr(e.message);
    }
    setAvatarBusy(false);
  };

  const removeAvatar = async () => {
    setAvatarBusy(true); setErr("");
    try {
      const saved = await api.removeAvatar();
      setLiveUser(u => ({ ...u, ...saved }));
      onSave(saved, { silent: true });
    } catch (e) {
      setErr(e.message);
    }
    setAvatarBusy(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setErr("");
    try {
      const patch = { display_name: displayName, init };
      if (newPass) {
        if (newPass.length < 6) { setErr("passwordใหม่ต้องมีอย่างน้อย 6 ตัวอักษร"); setSaving(false); return; }
        patch.current_password = curPass;
        patch.new_password = newPass;
      }
      const saved = await api.updateProfile(patch);
      onSave(saved);
    } catch (e) {
      setErr(e.message);
    }
    setSaving(false);
  };

  return (
    <div style={{position:"fixed",inset:0,background:"rgba(20,10,12,.55)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200,padding:24}}>
      <div style={{background:"var(--surface)",borderRadius:12,boxShadow:"0 8px 40px rgba(0,0,0,.35)",width:"100%",maxWidth:440,maxHeight:"90vh",display:"flex",flexDirection:"column"}} onClick={e=>e.stopPropagation()}>
        <div style={{padding:"20px 24px",borderBottom:"1px solid var(--line)",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0}}>
          <h3 style={{margin:0,fontSize:17}}>แก้ไขโปรไฟล์</h3>
          <button className="icon-btn" onClick={onClose}><Icon name="x"/></button>
        </div>
        <form id="profile-form" onSubmit={submit} style={{padding:"0 24px",display:"flex",flexDirection:"column",gap:14,overflowY:"auto",flex:1}}>
          {err && <div className="notice notice-err" style={{marginTop:16}}><Icon name="alert"/><div>{err}</div></div>}

          <div className="vcenter" style={{gap:16,marginTop:16}}>
            <div style={{position:"relative",width:64,height:64,flexShrink:0}}>
              <Avatar user={liveUser} size="lg" style={{width:64,height:64,fontSize:20}}/>
              {avatarBusy && <div style={{position:"absolute",inset:0,display:"grid",placeItems:"center",background:"rgba(0,0,0,.35)",borderRadius:"50%"}}><LoadingSpinner/></div>}
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{display:"none"}} onChange={pickAvatar}/>
              <button type="button" className="btn btn-outline btn-sm" onClick={()=>fileRef.current?.click()} disabled={avatarBusy}>
                <Icon name="paperclip" style={{width:14,height:14}}/> เปลี่ยนภาพ
              </button>
              {liveUser.avatar_path && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={removeAvatar} disabled={avatarBusy}>
                  <Icon name="x" style={{width:14,height:14}}/> ลบภาพ
                </button>
              )}
              <span className="hint">JPG, PNG, WEBP ไม่เกิน 2 MB</span>
            </div>
          </div>

          <div className="field" style={{marginTop:4}}>
            <label>ชื่อแสดง <span className="req">*</span></label>
            <input className="input" value={displayName} onChange={e=>setDisplayName(e.target.value)} required/>
          </div>
          <div className="field">
            <label>ตัวย่อ</label>
            <input className="input" value={init} onChange={e=>setInit(e.target.value)} maxLength={5} placeholder="เช่น วว"/>
          </div>

          <hr className="divider" style={{border:"none",borderTop:"1px solid var(--line)",margin:"6px 0"}}/>
          <p className="sm muted" style={{margin:0}}>เปลี่ยนpassword (เว้นว่างถ้าไม่ต้องการเปลี่ยน)</p>

          <div className="field">
            <label>passwordปัจจุบัน</label>
            <input className="input" type="password" value={curPass} onChange={e=>setCurPass(e.target.value)} autoComplete="current-password"/>
          </div>
          <div className="field">
            <label>passwordใหม่</label>
            <div style={{position:"relative"}}>
              <input className="input" style={{paddingRight:40}} type={showPass ? "text" : "password"} value={newPass} onChange={e=>setNewPass(e.target.value)} autoComplete="new-password" minLength={6}/>
              <button type="button" onClick={()=>setShowPass(v=>!v)} aria-label={showPass ? "ซ่อนpassword" : "แสดงpassword"}
                style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",padding:4,display:"flex",color:"var(--ink-3)"}}>
                <Icon name={showPass ? "eyeOff" : "eye"} style={{width:18,height:18}}/>
              </button>
            </div>
            <span className="hint">อย่างน้อย 6 ตัวอักษร</span>
          </div>

        </form>
        <div className="modal-f">
          <button type="button" className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
          <button type="submit" form="profile-form" className="btn btn-primary" disabled={saving}>
            {saving ? <LoadingSpinner/> : "บันทึก"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- User menu (dropdown) ---------------- */
function UserMenu({ user, role, roleLabels, onEditProfile, onSecurity, onDelegate, onSignatures, onSignQueue, onLogout, onSwitchRole, size = "md" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const isSm = size === "sm";

  return (
    <div ref={ref} style={{position:"relative"}}>
      <button type="button" onClick={()=>setOpen(v=>!v)}
        className="vcenter" style={{gap:isSm?9:10,padding:isSm?"0 6px":"6px 8px",background:"none",border:"none",cursor:"pointer",width:"100%",textAlign:"left",borderRadius:8,color:"inherit"}}>
        <Avatar user={user} size={isSm ? "sm" : "md"}/>
        {isSm ? (
          <div style={{lineHeight:1.4,textAlign:"left"}}>
            <div className="sm" style={{fontWeight:600}}>{(user.display_name||"").split(" ")[0]}</div>
            <div className="faint tiny">{roleLabel(role, roleLabels)}</div>
          </div>
        ) : (
          <div style={{flex:1,minWidth:0}}>
            <div className="sm" style={{fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{user.display_name}</div>
            <div className="faint tiny">{roleLabel(role, roleLabels)}</div>
          </div>
        )}
        <Icon name="chevD" style={{width:14,height:14,flexShrink:0,opacity:.6}}/>
      </button>
      {open && (
        <div className="card" style={{position:"absolute",bottom:isSm?"auto":"calc(100% + 6px)",top:isSm?"calc(100% + 6px)":"auto",right:0,minWidth:220,maxWidth:320,padding:6,zIndex:100,boxShadow:"0 8px 30px rgba(0,0,0,.18)"}}>
          <div style={{padding:"8px 10px 10px",borderBottom:"1px solid var(--line)",marginBottom:4}}>
            <div className="sm" style={{fontWeight:600}}>{user.display_name}</div>
            <div className="faint tiny">{roleLabel(role, roleLabels)}</div>
            <div className="faint tiny" style={{marginTop:8,textTransform:"uppercase",letterSpacing:".04em"}}>กลุ่มงานที่สังกัด</div>
            {(user.member_groups || []).length > 0
              ? (user.member_groups || []).map(g => (
                  <div key={g.name} className="vcenter sm" style={{gap:6,marginTop:4}}>
                    <Icon name="users" style={{width:14,height:14,color:"var(--maroon)",flexShrink:0}}/>
                    <span>{g.name}</span>
                    {g.leader && <span className="badge badge-maroon" style={{fontSize:10}}>หัวหน้ากลุ่ม</span>}
                  </div>
                ))
              : <div className="faint sm" style={{marginTop:4}}>— ยังไม่ได้สังกัดกลุ่ม —</div>}
          </div>
          {Array.isArray(user.roles) && user.roles.length > 1 && (
            <>
              <div className="faint tiny" style={{padding:"6px 10px 4px",textTransform:"uppercase",letterSpacing:".04em"}}>ใช้งานในบทบาท</div>
              {(() => {
                // map บทบาทหัวหน้ากลุ่ม → ชื่อกลุ่ม เพื่อto ท้ายชื่อตำแหน่ง
                const lgMap = {};
                (user.leader_groups || []).forEach(g => { if (g.leader_role) lgMap[g.leader_role] = g.name; });
                // บทบาทหัวหน้าธุรการที่ได้รับมอบหมาย → to ท้าย "(แทน ชื่อผู้มอบ)"
                const delegated = !user.can_delegate && (user.delegated_from || []).length > 0;
                return user.roles.map(r => (
                  <button key={r} className="nav-item" onClick={()=>{ setOpen(false); if (r!==role && onSwitchRole) onSwitchRole(r); }}
                    style={{fontWeight: r===role?700:400}}>
                    <Icon name={r===role?"check":"shield"} style={{width:16,height:16,opacity:r===role?1:.5}}/>
                    {roleLabel(r, roleLabels)}{lgMap[r] ? ' ' + lgMap[r] : ''}
                    {r === 'head_secretary' && delegated && <span className="faint tiny"> (แทน {user.delegated_from.map(d => d.display_name).join(', ')})</span>}
                  </button>
                ));
              })()}
              <div style={{borderTop:"1px solid var(--line)",margin:"4px 0"}}/>
            </>
          )}
          <button className="nav-item" onClick={()=>{ setOpen(false); onEditProfile(); }}>
            <Icon name="edit" style={{width:16,height:16}}/> แก้ไขโปรไฟล์
          </button>
          {onSignatures && (
            <button className="nav-item" onClick={()=>{ setOpen(false); onSignatures(); }}>
              <Icon name="stamp" style={{width:16,height:16}}/> ลายเซ็นของฉัน
            </button>
          )}
          {onSignQueue && (
            <button className="nav-item" onClick={()=>{ setOpen(false); onSignQueue(); }}>
              <Icon name="send" style={{width:16,height:16}}/> คำขอลงนามเอกสาร
            </button>
          )}
          {onDelegate && user.can_delegate && (
            <button className="nav-item" onClick={()=>{ setOpen(false); onDelegate(); }}>
              <Icon name="users" style={{width:16,height:16}}/> ผู้ทำหน้าที่แทน
            </button>
          )}
          {onSecurity && (
            <button className="nav-item" onClick={()=>{ setOpen(false); onSecurity(); }}>
              <Icon name="shieldCheck" style={{width:16,height:16}}/> ความปลอดภัยบัญชี
            </button>
          )}
          <button className="nav-item" onClick={()=>{ setOpen(false); onLogout(); }}>
            <Icon name="logout" style={{width:16,height:16}}/> ออกจากระบบ
          </button>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════
   NotificationBell — กระดิ่งแจ้งเตือน (poll 60s)
══════════════════════════════════════════════════════════ */
const NOTIF_TYPE_LABEL = {
  assigned:'ได้รับมอบหมายงาน',
  pre_14:'ใกล้ครบกำหนด (14 วัน)', pre_7:'ใกล้ครบกำหนด (7 วัน)',
  pre_3:'ใกล้ครบกำหนด (3 วัน)',   pre_1:'ใกล้ครบกำหนด (1 วัน)',
  over_1:'เกินกำหนด 1 วัน',       over_3:'เกินกำหนด 3 วัน',
  over_7:'เกินกำหนด 7 วัน',       over_weekly:'แจ้งเตือนซ้ำรายสัปดาห์',
  escalate_7:'Escalate ≥7 วัน',   escalate_15:'Escalate ≥15 วัน',
  escalate_30:'Escalate ≥30 วัน',
  sign_request:'ขอให้ลงนามเอกสาร', sign_done:'ลงนามครบทุกคน', sign_rejected:'เอกสารถูกส่งคืน',
};

/* ── เสียงกระดิ่งแจ้งเตือน (WebAudio — ไม่ต้องใช้ไฟล์เสียง) · ตั้งค่าเก็บในเบราว์เซอร์ของผู้ใช้ ── */
const NOTIF_SOUND_KEY = 'cgts_notif_sound';
function getNotifSound() {
  try { const v = JSON.parse(localStorage.getItem(NOTIF_SOUND_KEY) || 'null');
        if (v && typeof v.vol === 'number') return { vol: Math.max(0, Math.min(100, v.vol)), muted: !!v.muted }; } catch (e) {}
  return { vol: 80, muted: false };   // ค่าเริ่มต้น 80%
}
function setNotifSound(v) { try { localStorage.setItem(NOTIF_SOUND_KEY, JSON.stringify(v)); } catch (e) {} }
let _chimeCtx = null;
function chimeCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!_chimeCtx) _chimeCtx = new AC();
  if (_chimeCtx.state === 'suspended') _chimeCtx.resume().catch(()=>{});
  return _chimeCtx;
}
// เบราว์เซอร์อนุญาตให้เล่นเสียงหลังผู้ใช้โต้ตอบกับหน้าแล้ว — ปลุก AudioContext ตั้งแต่คลิกแรก
if (typeof document !== 'undefined') {
  const wake = () => { try { chimeCtx(); } catch (e) {} document.removeEventListener('pointerdown', wake); document.removeEventListener('keydown', wake); };
  document.addEventListener('pointerdown', wake); document.addEventListener('keydown', wake);
}
function playChime(force) {
  const { vol, muted } = getNotifSound();
  if ((muted && !force) || vol <= 0) return;
  const ctx = chimeCtx(); if (!ctx) return;
  const peak = 0.6 * (vol / 100);
  const t0 = ctx.currentTime + 0.02;
  // กระดิ่ง 2 จังหวะสั้น ๆ (E6 → B5) พร้อมฮาร์มอนิกบาง ๆ
  [[1318.5, 0], [987.8, 0.16]].forEach(([f, dt]) => {
    [[1, 1], [2.76, 0.18]].forEach(([mul, amp]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, t0 + dt);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * amp), t0 + dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.55);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + dt); o.stop(t0 + dt + 0.6);
    });
  });
}

function NotificationBell({ onOpenCase, onOpenCircular, onOpenSignQueue }) {
  const [items,  setItems]  = useState([]);
  const [unread, setUnread] = useState(0);
  const [open,   setOpen]   = useState(false);
  const ref = useRef(null);

  const [sound, setSound] = useState(getNotifSound);
  const lastIdRef = useRef(null);   // id การแจ้งเตือนล่าสุดที่เห็นแล้ว (null = ยังไม่โหลดครั้งแรก)
  const updSound = (patch) => { const v = { ...sound, ...patch }; setSound(v); setNotifSound(v); };

  const load = useCallback(() => {
    api.getNotifications(50)
       .then(r => {
         const list = r.items || [];
         const maxId = list.reduce((m, n) => Math.max(m, Number(n.id) || 0), 0);
         // มีการแจ้งเตือนใหม่ที่ยังไม่อ่านตั้งแต่รอบก่อน → เล่นเสียงกระดิ่ง (ไม่เล่นตอนเปิดหน้าครั้งแรก)
         if (lastIdRef.current !== null && list.some(n => (Number(n.id) || 0) > lastIdRef.current && !n.read_at)) playChime();
         lastIdRef.current = Math.max(lastIdRef.current || 0, maxId);
         setItems(list); setUnread(r.unread || 0);
       })
       .catch(()=>{});
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const markRead = (item) => {
    if (!item.read_at) {
      api.markNotifRead(item.id).then(() => {
        setItems(ns => ns.map(n => n.id === item.id ? {...n, read_at: new Date().toISOString()} : n));
        setUnread(u => Math.max(0, u - 1));
      }).catch(()=>{});
    }
    if (item.notif_type === 'circular') {
      const cid = parseInt(String(item.case_id || '').replace('CIR-', ''), 10);
      if (cid && onOpenCircular) { setOpen(false); onOpenCircular(cid); }
      return;
    }
    if (item.notif_type === 'sign_request' && onOpenSignQueue) { setOpen(false); onOpenSignQueue(); return; }
    if (item.case_id && onOpenCase) { setOpen(false); onOpenCase(item.case_id); }
  };

  const markAll = () => {
    api.markAllNotifsRead().then(() => {
      setItems(ns => ns.map(n => ({...n, read_at: n.read_at || new Date().toISOString()})));
      setUnread(0);
    }).catch(()=>{});
  };

  const timeAgo = (iso) => {
    if (!iso) return '';
    const d = Math.floor((Date.now() - new Date(iso)) / 60000);
    if (d < 1)   return 'เมื่อกี้';
    if (d < 60)  return `${d} นาทีที่แล้ว`;
    if (d < 1440) return `${Math.floor(d/60)} ชั่วโมงที่แล้ว`;
    return `${Math.floor(d/1440)} วันที่แล้ว`;
  };

  const notifColor = (type) => {
    if (type === 'assigned')           return 'var(--ok)';
    if (type === 'circular')           return 'var(--info)';
    if (type === 'sign_request')       return 'var(--accent)';
    if (type === 'sign_done')          return 'var(--ok)';
    if (type?.startsWith('pre'))       return 'var(--warn)';
    if (type?.startsWith('escalate'))  return '#9333ea';
    return 'var(--danger)';
  };

  return (
    <div ref={ref} style={{position:'relative'}}>
      <button onClick={()=>setOpen(v=>!v)}
        style={{position:'relative',background:'none',border:'none',cursor:'pointer',
          padding:'6px 8px',borderRadius:8,color:'inherit',display:'flex',alignItems:'center'}}>
        <Icon name="bell" style={{width:20,height:20,color:unread>0?'var(--danger)':'var(--ink-2)'}}/>
        {unread > 0 && (
          <span style={{position:'absolute',top:2,right:2,
            background:'var(--danger)',color:'#fff',borderRadius:999,
            fontSize:10,fontWeight:700,minWidth:16,height:16,boxSizing:'border-box',
            display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'0 4px',
            lineHeight:1,border:'2px solid var(--surface)'}}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="card" style={{
          position:'absolute',top:'calc(100% + 8px)',right:0,
          width:'min(400px,95vw)',maxHeight:'min(520px,80vh)',
          display:'flex',flexDirection:'column',
          boxShadow:'0 12px 40px rgba(0,0,0,.18)',zIndex:500,padding:0,overflow:'hidden',
        }}>
          {/* header */}
          <div style={{padding:'12px 16px',borderBottom:'1px solid var(--line)',
            display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
            <div style={{fontWeight:700,fontSize:14}}>
              การแจ้งเตือน
              {unread > 0 && <span style={{marginLeft:8,background:'var(--danger)',
                color:'#fff',borderRadius:12,fontSize:11,fontWeight:700,padding:'1px 7px'}}>
                {unread}
              </span>}
            </div>
            {unread > 0 && (
              <button onClick={markAll}
                style={{fontSize:11,color:'var(--maroon)',background:'none',border:'none',
                  cursor:'pointer',padding:'2px 6px',borderRadius:6,fontWeight:600}}>
                อ่านทั้งหมด
              </button>
            )}
          </div>
          {/* เสียงแจ้งเตือน */}
          <div style={{padding:'8px 16px',borderBottom:'1px solid var(--line)',display:'flex',alignItems:'center',gap:10,flexShrink:0,fontSize:12}}>
            <button title={sound.muted ? 'เปิดเสียง' : 'ปิดเสียง'} onClick={()=>{ updSound({ muted: !sound.muted }); if (sound.muted) setTimeout(()=>playChime(true), 0); }}
              style={{background:'none',border:'1px solid var(--line)',borderRadius:8,cursor:'pointer',padding:'2px 8px',fontSize:14,lineHeight:1.4}}>
              {sound.muted || sound.vol === 0 ? '🔕' : '🔔'}
            </button>
            <span className="muted" style={{whiteSpace:'nowrap'}}>เสียงแจ้งเตือน</span>
            <input type="range" min="0" max="100" step="5" value={sound.vol} disabled={sound.muted}
              aria-label="ระดับเสียงแจ้งเตือน" style={{flex:1,accentColor:'var(--maroon)'}}
              onChange={e=>updSound({ vol: Number(e.target.value) })}
              onMouseUp={()=>playChime(true)} onTouchEnd={()=>playChime(true)} onKeyUp={()=>playChime(true)}/>
            <span className="tnum" style={{width:34,textAlign:'right',color: sound.muted ? 'var(--ink-4)' : 'inherit'}}>{sound.muted ? 'ปิด' : sound.vol + '%'}</span>
          </div>

          {/* list */}
          <div style={{overflowY:'auto',flex:1}}>
            {items.length === 0 ? (
              <div style={{padding:32,textAlign:'center',color:'var(--ink-3)',fontSize:13}}>
                ไม่มีการแจ้งเตือน
              </div>
            ) : items.map(n => (
              <button key={n.id} onClick={()=>markRead(n)}
                style={{display:'block',width:'100%',textAlign:'left',
                  background: n.read_at ? 'none' : 'rgba(107,29,42,.04)',
                  border:'none',borderBottom:'1px solid var(--line)',
                  padding:'10px 16px',cursor:'pointer',transition:'background .15s'}}
                onMouseEnter={e=>e.currentTarget.style.background='var(--surface-2)'}
                onMouseLeave={e=>e.currentTarget.style.background=n.read_at?'none':'rgba(107,29,42,.04)'}>
                <div style={{display:'flex',gap:10,alignItems:'flex-start'}}>
                  <div style={{width:8,height:8,borderRadius:'50%',flexShrink:0,marginTop:5,
                    background: n.read_at ? 'var(--ink-4)' : notifColor(n.notif_type)}}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12,fontWeight: n.read_at ? 400 : 600,
                      color: n.read_at ? 'var(--ink-2)' : 'var(--ink)',
                      lineHeight:1.4,marginBottom:2}}>
                      {n.title}
                    </div>
                    {n.body && <div style={{fontSize:11,color:'var(--ink-3)',lineHeight:1.4,marginBottom:3}}>
                      {n.body}
                    </div>}
                    <div style={{fontSize:10,color:'var(--ink-4)',display:'flex',gap:8}}>
                      <span style={{background:'var(--surface-2)',borderRadius:4,padding:'1px 5px'}}>
                        {NOTIF_TYPE_LABEL[n.notif_type] || n.notif_type}
                      </span>
                      <span>{timeAgo(n.created_at)}</span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AdminApp({ user, setUser, go, theme, setTheme, onLogout }) {
  const role = user.role;
  const execRoles = ['dir_legal','dir_legal2','dir_legal3','dir_admin','deputy_secretary','secretary'];
  const [view, setView] = useState(execRoles.includes(role) ? "exec" : "dashboard");
  const [sel,  setSel]              = useState(null);
  const [cases, setCases]           = useState([]);
  const [officers, setOfficers]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [roleLabels, setRoleLabels] = useState(window.__ROLE_LABELS__ || {});
  const [pendingProposals, setPendingProposals] = useState([]);

  useEffect(() => {
    Promise.all([api.getCases(), api.getOfficers()])
      .then(([c, o]) => { setCases(c); setOfficers(o); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (isDirLegal(role) || role === 'dir_admin' || role === 'admin') {
      api.getAssignProposals().then(setPendingProposals).catch(() => {});
    }
  }, [role]);

  // หนังสือเวียนที่ยังไม่อ่าน (badge ในเมนู)
  const [circUnread, setCircUnread] = useState(0);
  const [circOpenId, setCircOpenId] = useState(null);
  const loadCircUnread = useCallback(() => {
    api.getCirculars().then(r => setCircUnread((r.items || []).filter(c => !c.my_read_at).length)).catch(() => {});
  }, []);
  useEffect(() => { loadCircUnread(); const t = setInterval(loadCircUnread, 60000); return () => clearInterval(t); }, [loadCircUnread]);

  // เอกสารที่ถึงลำดับลงนามของผู้ใช้ (ทดลอง — badge เมนู "เอกสารรอลงนาม")
  const [signQueue, setSignQueue] = useState(0);
  const loadSignQueue = useCallback(() => {
    api.getSignQueueCount().then(r => setSignQueue(r.pending || 0)).catch(() => {});
  }, []);
  useEffect(() => { loadSignQueue(); const t = setInterval(loadSignQueue, 60000); return () => clearInterval(t); }, [loadSignQueue]);

  const refreshCases = async () => {
    const fresh = await api.getCases().catch(() => cases);
    setCases(fresh);
  };
  // โหลดรายการsubjectใหม่ทุกครั้งที่เปิดหน้ารายการ (subjectที่เพิ่งถูกส่งรายงาน/มอบหมายจะขึ้นทันที)
  useEffect(() => { if (["proposals", "cases"].includes(view)) refreshCases(); }, [view]);

  const counts = {
    newQ: role === 'head_secretary'
      ? cases.filter(c => (!c.assignee && c.status === 'received') || (c.ext_sent_at && c.status !== 'closed')).length
      : role === 'officer'
      ? cases.filter(c => !['investigating','reporting','closed','rejected'].includes(c.status)).length
      : cases.filter(c=>["received","screening"].includes(c.status)).length,
    completedQ: cases.filter(c => c.status === 'closed' && !c.has_archive).length,
    pendingProposals: isDirLegal(role)
      ? cases.filter(c => {
          const myGroups = (user?.leader_groups || []).map(g => g.name);
          return (myGroups.includes(c.assigned_group) && (c.group_recv_no || c.lawyer || c.report_sent_at || (user?.officer_id && String(c.assignee) === String(user.officer_id)))) || (c.group_recv_no && (c.co_groups || []).some(g => myGroups.includes(g) && !(c.child_groups || []).includes(g))) ||
                 (user?.officer_id && String(c.lawyer) === String(user.officer_id));
        }).length
      : pendingProposals.length + ((role === 'dir_admin' || role === 'admin') ? cases.filter(c => c.boss_since).length : 0),
    circularsUnread: circUnread,
    signQueue,
    signQueueOpen: view === "sign-queue",
  };
  const nav    = navFor(role, counts, user);
  /* รีเฟรชหน้า (F5 / สลับบทบาท) → คงหน้าจอโหลดแบบโลโก้to จนข้อมูลชุดแรกพร้อม แทน skeleton
     (เข้าสู่ระบบใหม่จากฟอร์ม → แสดง skeleton ตามปกติ) */
  const [bootHold] = useState(() => !!window.__INITIAL_USER__ && !window.__CGTS_BOOTED__);
  useEffect(() => { if (!loading) window.__CGTS_BOOTED__ = true; }, [loading]);
  /* แท็บล่าสุดของแต่ละกลุ่มเมนู Admin — กลับมาที่กลุ่มเดิมจะเปิดแท็บที่ดูค้างไว้ */
  const lastTabRef = React.useRef({});
  const tabGroup = tabGroupOf(role, counts, view);
  if (tabGroup) lastTabRef.current[tabGroup.key] = view;
  const [detailFrom, setDetailFrom] = useState(null);
  const openCase = (id) => { setSel(id); setDetailFrom(view === "my-history" ? "my-history" : null); setView("case-detail"); };
  const openCircular = (id) => { setCircOpenId(id); setView("circulars"); };
  const updateCase = async (id, patch) => {
    try {
      const updated = await api.updateCase(id, patch);
      setCases(cs => cs.map(c => c.id === id ? { ...c, ...updated } : c));
    } catch(e) {
      alert(e.message);
    }
  };

  const sectionTitle = {
    exec:"Dashboard ผู้บริหาร",
    dashboard:"แดชบอร์ด", cases:"จัดการsubject", completed:"subjectดำเนินการเสร็จแล้ว", archived:"subjectที่ถูกจัดเก็บ",
    "case-detail":"รายละเอียดสำนวน", import:"นำเข้าsubject", "my-history":"subjectที่ผ่านมือฉัน",
    vault:"คลังสำนวน", reports:"รายงาน", users:"จัดการผู้ใช้", proposals:"ข้อเสนอรอพิจารณา",
    todos:"รายการที่ต้องทำ", sla:"ตั้งค่า SLA", roles:"ชื่อบทบาท",
    "officers-mgt":"จัดการบุคลากร", lookup:"รายการอ้างอิง", testdata:"จัดการข้อมูลทดสอบ",
    backup:"สำรองข้อมูล",
    calendar:"ปฏิทินการดำเนินงาน",
    circulars:"หนังสือเวียน",
    "sign-queue":"เอกสารรอลงนาม",
    "ai-settings":"ตั้งค่าระบบ · ผู้ช่วย AI", system:"ตั้งค่าระบบ", "system-security":"ตั้งค่าระบบ · ความปลอดภัย",
    "system-upload":"ตั้งค่าระบบ · ไฟล์อัปโหลด", "system-dsig":"ตั้งค่าระบบ · ลายเซ็นดิจิทัล", "system-case":"ตั้งค่าระบบ · รหัสสำนวน / เลขรับ", "system-database":"ตั้งค่าระบบ · ฐานข้อมูล",
    "agencies":"หน่วยงานที่ส่งsubject", "ext-agencies":"หน่วยงานภายนอก (ส่งรายงาน)",
    "audit-log":"บันทึกการใช้งาน (Audit log)",
  }[view] || "";

  let content;
  if (loading) {
    content = bootHold ? null : <PageSkeleton/>;
  } else if (view === "case-detail") {
    content = <CaseDetail key={sel} cid={sel} cases={cases} officers={officers} back={()=>setView(detailFrom || (isDirLegal(role) ? "proposals" : "cases"))} updateCase={updateCase} role={role}
      currentUser={user} onCaseDeleted={id=>setCases(cs=>cs.filter(c=>c.id!==id))} onRefresh={refreshCases} onOpenCase={openCase}/>;
  } else if (view === "sign-queue") {
    content = <SignQueuePage currentUser={user} onOpenCase={openCase} onChanged={loadSignQueue}/>;
  } else if (view === "exec") {
    content = <ExecDashboard currentUser={user} onOpenCase={openCase}/>;
  } else if (view === "proposals") {
    const canApproveProposals = role === "dir_admin" || role === "admin";
    if (isDirLegal(role)) {
      // นิติการ: เห็นsubjectที่ clerk เกษียนเข้ากลุ่มที่ตนเป็นหัวหน้า + subjectที่ถูกมอบหมายเป็นนิติกร
      const myGroups = (user?.leader_groups || []).map(g => g.name);
      const myCases = (cases || []).filter(c =>
        (myGroups.includes(c.assigned_group) && (c.group_recv_no || c.lawyer || c.report_sent_at || (user?.officer_id && String(c.assignee) === String(user.officer_id)))) || (c.group_recv_no && (c.co_groups || []).some(g => myGroups.includes(g) && !(c.child_groups || []).includes(g))) ||
        (user?.officer_id && String(c.lawyer) === String(user.officer_id))
      );
      content = <CaseListPage key={view} cases={myCases} officers={officers} openCase={openCase}
        title="subjectที่ได้รับมอบหมาย" sub="subjectที่เกษียนเข้ากลุ่มของท่าน รอพิจารณามอบหมายนิติกร"/>;
    } else {
      content = <AssignProposalsPage proposals={pendingProposals} officers={officers}
        top={canApproveProposals ? <BossReportQueue cases={cases} officers={officers} openCase={openCase}/> : null}
        openCase={openCase}
        canApprove={canApproveProposals}
        title={canApproveProposals ? "ข้อเสนอรอพิจารณา" : "subjectที่ได้รับมอบหมาย"}
        sub={canApproveProposals ? "ข้อเสนอมอบหมายสำนวนจากหัวหน้าธุรการ" : "subjectที่หัวหน้าธุรการเสนอมายังกลุ่มของท่าน"}
        onApproved={(caseId) => {
          api.getAssignProposals().then(setPendingProposals).catch(()=>{});
          refreshCases();
          openCase(caseId);
        }}/>;
    }
  } else if (view === "dashboard") {
    content = (role === "officer" || role === "clerk")
      ? <OfficerDashboard cases={cases} officers={officers} openCase={openCase} setView={setView}/>
      : role === "head_secretary"
      ? <HeadSecretaryDashboard cases={cases} officers={officers} openCase={openCase} setView={setView}
          onProposed={() => refreshCases()}/>
      : isDirLegal(role)
      ? <DirLegalDashboard cases={cases} officers={officers} openCase={openCase} setView={setView}/>
      : <DirAdminDashboard cases={cases} officers={officers} setView={setView}/>;
  } else if (view === "cases") {
    const caseListTitle = role === "head_secretary" ? "subjectรอเกษียน" : role === "clerk" ? "งานที่ได้รับมอบหมาย" : "จัดการsubjectร้องเรียน–ร้องทุกข์";
    const caseListSub   = role === "head_secretary" ? "สำนวนที่ยังไม่ได้รับมอบหมาย — เลือกเพื่อนำเสนอผู้อำนวยการ" : role === "clerk" ? "งานที่หัวหน้าธุรการมอบหมายให้" : undefined;
    const caseListRows  = role === "head_secretary" ? cases.filter(c => c.status !== "closed") : cases;
    content = <CaseListPage key={view} cases={caseListRows} officers={officers} openCase={openCase}
      title={caseListTitle} sub={caseListSub}
      top={(role === "head_secretary" || role === "admin") ? <ExternalSignQueue cases={cases} openCase={openCase}/> : null}
      defaultStatus={role === "head_secretary" ? "received" : "all"}/>;
  } else if (view === "completed") {
    content = <CaseListPage key={view} cases={cases.filter(c => c.status === "closed" && !c.has_archive)} officers={officers} openCase={openCase}
      title="subjectดำเนินการเสร็จแล้ว" sub="subjectที่ ผอ.สำนัก ออกคำสั่งขั้นสุดท้ายแล้ว — เลือกเพื่อเก็บsubjectหรือดำเนินการเป็นsubjectใหม่"/>;
  } else if (view === "my-history") {
    content = <MyCaseHistoryPage openCase={openCase}/>;
  } else if (view === "archived") {
    content = <CaseListPage key={view} cases={cases.filter(c => c.status === "closed" && c.has_archive)} officers={officers} openCase={openCase}
      title="subjectที่ถูกจัดเก็บ" sub="subjectที่เก็บเสร็จสิ้นแล้ว รวมถึงsubjectเดิมที่ถูกนำไปดำเนินการเป็นsubjectใหม่"
      defaultStatus="closed"/>;
  } else if (view === "import") {
    content = <ImportDocument back={()=>{ setView("dashboard"); refreshCases(); }}/>;
  } else if (view === "circulars") {
    content = <CircularsPage user={user} openId={circOpenId} onOpened={() => setCircOpenId(null)} onChanged={loadCircUnread} openCase={openCase}/>;
  } else if (view === "vault") {
    content = <VaultPage cases={cases} role={role} openCase={openCase} refresh={refreshCases}/>;
  } else if (view === "reports") {
    content = <ReportCenter role={role}/>;
  } else if (view === "users" && canManageUsers(user)) {
    content = <UserManagementPage currentUser={user} officers={officers} roleLabels={roleLabels}/>;
  } else if (view === "officers-mgt" && role === "admin") {
    content = <OfficerManagePage roleLabels={roleLabels}/>;
  } else if (view === "lookup" && role === "admin") {
    content = <LookupManagePage/>;
  } else if (view === "roles" && role === "admin") {
    content = <RoleLabelsPage roleLabels={roleLabels} onUpdate={setRoleLabels}/>;
  } else if (view === "todos") {
    content = <TodoPage/>;
  } else if (view === "sla" && (role === "admin" || isDirLegal(role) || role === "head_secretary")) {
    content = <SlaSettingsPage currentUser={user}/>;
  } else if ((view === "system" || view.startsWith("system-")) && role === "admin") {
    content = <SystemSettingsPage key={view} tab={view === "system" ? "general" : view.slice(7)}/>;
  } else if (view === "ai-settings" && role === "admin") {
    content = <AiSettingsPage/>;
  } else if (view === "testdata" && role === "admin") {
    content = <TestDataPage cases={cases} onChanged={refreshCases}/>;
  } else if (view === "backup" && (role === "admin" || role === "dir_admin" || role === "head_secretary")) {
    content = <BackupPage currentUser={user} onChanged={refreshCases}/>;
  } else if (view === "ext-agencies" && (role === "admin" || role === "head_secretary")) {
    content = <ChannelManagePage mode="external"/>;
  } else if (view === "agencies" && (role === "admin" || role === "head_secretary")) {
    content = <ChannelManagePage/>;
  } else if (view === "audit-log" && (role === "admin" || role === "head_secretary")) {
    content = <AuditLogPage role={role} openCase={openCase}/>;
  } else if (view === "groups" && role === "admin") {
    content = <GroupsPage currentUser={user}/>;
  } else if (view === "my-group" && user?.leader_of_group) {
    content = <MyGroupPage currentUser={user}/>;
  } else if (view === "calendar") {
    content = <CalendarPage officers={officers} currentUser={user}/>;
  }

  const [showProfile, setShowProfile] = useState(false);
  const [showSignatures, setShowSignatures] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showDelegate, setShowDelegate] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(null); // ชื่อบทบาทที่กำลังสลับไป (แสดง overlay)

  const handleLogout = async () => {
    if (user.is_impersonating) {
      try {
        await api.stopImpersonating();
        window.location.reload();
      } catch(e) { alert(e.message); }
      return;
    }
    await api.logout().catch(() => {});
    onLogout();
  };

  const handleProfileSave = (saved, opts) => {
    setUser(u => ({ ...u, ...saved }));
    if (!opts?.silent) setShowProfile(false);
  };

  const handleStopImpersonating = async () => {
    try {
      await api.stopImpersonating();
      window.location.reload();
    } catch(e) { alert(e.message); }
  };

  const handleSwitchRole = async (newRole) => {
    const label = roleLabel(newRole, roleLabels);
    setSwitchingRole(label); // overlay บนหน้าเดิม (ช่วงก่อนรีโหลด)
    // ตั้ง flag ให้ index.php แสดง overlay ทันทีหลังรีโหลด (ครอบช่วง Babel/FOUC จนกว่า React จะ mount)
    try { sessionStorage.setItem('__role_switching__', label); } catch(e) {}
    try {
      await api.switchRole(newRole);
      window.location.reload(); // โหลดใหม่เพื่อให้เมนู/สิทธิ์ตรงกับบทบาทใหม่
    } catch(e) { setSwitchingRole(null); try { sessionStorage.removeItem('__role_switching__'); } catch(_) {} alert(e.message); }
  };

  return (
    <div className="admin">
      {loading && bootHold && (
        /* หน้าจอโลโก้แบบเดียวกับตอนเปิดระบบ (CSS #app-boot อยู่ใน index.php) — to เนื่องจนข้อมูลชุดแรกพร้อม */
        <div id="app-boot" style={{position:"fixed",inset:0,zIndex:9000,background:"var(--bg)",animation:"none"}}>
          <div className="boot-mark"><span className="boot-ring"></span><img src="assets/ovec-logo.svg" alt=""/></div>
          <div className="boot-text">กำลังโหลดระบบ…</div>
          <div className="boot-bar"><span></span></div>
        </div>
      )}
      {switchingRole && (
        <div className="role-switch-overlay">
          <div className="role-switch-card">
            <div className="role-switch-spinner"><span></span><span></span><span></span></div>
            <div className="role-switch-title">กำลังสลับบทบาท</div>
            <div className="role-switch-sub">เปลี่ยนเป็น <b>{switchingRole}</b> — กรุณารอสักครู่</div>
          </div>
        </div>
      )}
      {user.is_impersonating && (
        <div style={{
          position:'fixed', top:0, left:0, right:0, zIndex:9999,
          background:'#7c2d12', color:'#fff',
          padding:'7px 20px', display:'flex', alignItems:'center',
          gap:10, fontSize:13, fontWeight:500, boxShadow:'0 2px 8px rgba(0,0,0,.4)',
        }}>
          <Icon name="eye" style={{width:15,height:15,flexShrink:0}}/>
          <span style={{flex:1}}>
            คุณกำลังสวมสิทธิ์เป็น <b>{user.display_name}</b> ({user.username})
            &nbsp;·&nbsp; Admin จริง: <b>{user.impersonator_name}</b>
          </span>
          <button onClick={handleStopImpersonating} style={{
            background:'rgba(255,255,255,.18)', border:'1px solid rgba(255,255,255,.4)',
            color:'#fff', borderRadius:6, padding:'3px 14px', cursor:'pointer', fontWeight:600, fontSize:13,
          }}>
            ↩ คืนสิทธิ์ Admin
          </button>
        </div>
      )}
      <aside className="sidebar" style={user.is_impersonating ? {marginTop:36} : {}}>
        <div className="sb-brand">
          <img src="assets/ovec-logo.svg" alt=""/>
          <div><div className="t1">งานนิติการ Vocational Education Commission</div><div className="t2">Legal Affairs Management System</div></div>
        </div>
        <nav className="sb-nav">
          {nav.map((n,i) => n.sec
            ? <div key={i} className="sb-section">{n.sec}</div>
            : <button key={i}
                className={"nav-item " + ((view===n.v || (view==="case-detail" && n.v==="cases") || (n.group && tabGroup?.key === n.group)) ? "active" : "")}
                onClick={() => setView(n.group ? (lastTabRef.current[n.group] || n.v) : n.v)}>
                <Icon name={n.ic}/> <span>{n.l}</span>
                {n.count ? <span className="count" style={{flex:"none"}}>{n.count}</span> : null}
              </button>
          )}
        </nav>
        {window.__APP_VERSION__ && (
          <div className="faint tiny" style={{padding:"12px 16px",borderTop:"1px solid var(--line)",textAlign:"center"}}>{window.__APP_VERSION__}</div>
        )}
      </aside>

      <main style={user.is_impersonating ? {marginTop:36} : {}}>
        <div className="topbar">
          <div className="vcenter" style={{gap:12}}>
            <span className="badge badge-maroon"><Icon name="shield" style={{width:13,height:13}}/> {roleLabel(role, roleLabels)}</span>
            <span className="faint sm">/ {sectionTitle}</span>
          </div>
          <div className="vcenter" style={{gap:8}}>
            <ThemeToggle theme={theme} setTheme={setTheme}/>
            <NotificationBell onOpenCase={openCase} onOpenCircular={openCircular} onOpenSignQueue={()=>setView("sign-queue")}/>
            <UserMenu user={user} role={role} roleLabels={roleLabels} onEditProfile={()=>setShowProfile(true)} onSecurity={()=>setShowSecurity(true)} onDelegate={()=>setShowDelegate(true)} onSignatures={()=>setShowSignatures(true)} onSignQueue={()=>setView("sign-queue")} onLogout={handleLogout} onSwitchRole={handleSwitchRole} size="sm"/>
          </div>
        </div>
        <div className="content">
          {tabGroup && !loading && (
            <div className="tabs page-tabs" role="tablist" aria-label={tabGroup.l}>
              {tabGroup.tabs.map(t => (
                <button key={t.v} role="tab" aria-selected={view === t.v} className={"tab" + (view === t.v ? " active" : "")} onClick={() => setView(t.v)}>
                  <Icon name={t.ic} style={{width:15,height:15}}/> {t.l}
                  {t.count ? <span className="count">{t.count}</span> : null}
                </button>
              ))}
            </div>
          )}
          {content}
        </div>
      </main>

      <AiChatWidget user={user} pages={nav.filter(n => n.v)} currentView={sectionTitle} currentCaseId={view === "case-detail" ? sel : null} onNavigate={setView} onOpenCase={openCase} onDataChanged={refreshCases}/>
      {showSecurity && <AccountSecurityModal user={user} onClose={()=>setShowSecurity(false)}/>}
      {showDelegate && <DelegateModal roleLabels={roleLabels} onClose={()=>setShowDelegate(false)}/>}
      {showProfile && (
        <ProfileModal user={user} onSave={handleProfileSave} onClose={()=>setShowProfile(false)}/>
      )}
      {showSignatures && <SignatureManagerModal onClose={()=>setShowSignatures(false)}/>}
    </div>
  );
}

/* ---------------- คลังสำนวน & ไฟล์ ---------------- */
/* ---------------- หนังสือเวียน (ทุกคนเปิดอ่านได้) ---------------- */
function CircularsPage({ user, openId, onOpened, onChanged, openCase }) {
  const [data, setData]   = useState(null);
  const [err, setErr]     = useState("");
  const [q, setQ]         = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingId, setLoadingId] = useState(null);

  const load = () => api.getCirculars().then(setData).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const open = (id) => {
    setLoadingId(id);
    api.getCircular(id).then(c => {
      setDetail(c);
      setData(d => d ? { ...d, items: d.items.map(x => x.id === id ? { ...x, my_read_at: x.my_read_at || new Date().toISOString(), read_count: c.readers.length } : x) } : d);
      onChanged && onChanged();
    }).catch(e => alert(e.message)).finally(() => setLoadingId(null));
  };
  useEffect(() => { if (openId) { open(openId); onOpened && onOpened(); } }, [openId]);

  const remove = async (c) => {
    if (!confirm(`ลบหนังสือเวียน "${c.subject}"?\n\nไฟล์แนบและการแจ้งเตือนจะถูกลบด้วย`)) return;
    try { await api.deleteCircular(c.id); setDetail(null); load(); onChanged && onChanged(); } catch (e) { alert(e.message); }
  };

  const fmt = (ts) => ts ? new Date(String(ts).replace(' ', 'T')).toLocaleString('th-TH', { dateStyle:'medium', timeStyle:'short' }) : '';
  const kw = q.trim().toLowerCase();
  const items = (data?.items || []).filter(c => (!onlyUnread || !c.my_read_at) &&
    (!kw || [c.subject, c.channel, c.agency, c.created_by_name, c.orig_doc_no].some(v => (v || '').toLowerCase().includes(kw))));
  const unread = (data?.items || []).filter(c => !c.my_read_at).length;
  const prioBadge = (p) => p && p !== 'ปกติ' ? <span className="badge badge-danger" style={{fontSize:11}}>{p}</span> : null;

  return (
    <div className="fade-in">
      <PageHead title="หนังสือเวียน" sub="หนังสือที่เวียนแจ้งผู้ใช้ทุกคน — เปิดอ่านได้ทุกบทบาท"/>
      {err && <div className="notice notice-err" style={{marginBottom:12}}><Icon name="alert"/><div>{err}</div></div>}
      <div className="vcenter between" style={{marginBottom:12,gap:10,flexWrap:"wrap"}}>
        <div className="fbar" style={{flex:'1 1 auto'}}>
          <div className="fbar-search" style={{flex:'0 1 320px'}}>
            <Icon name="search"/>
            <input className="input" placeholder="ค้นหาหัวข้อ / หน่วยงาน / ผู้เวียน…" value={q} onChange={e=>setQ(e.target.value)}/>
          </div>
          <div className="seg">
            <button className={!onlyUnread ? "active" : ""} onClick={()=>setOnlyUnread(false)}>ทั้งหมด</button>
            <button className={onlyUnread ? "active" : ""} onClick={()=>setOnlyUnread(true)}>ยังไม่อ่าน{unread ? ` (${unread})` : ""}</button>
          </div>
        </div>
        <span className="faint sm">ผู้ใช้ในระบบ {data?.recipients ?? '—'} คน</span>
      </div>
      <div className="card">
        {!data && !err && <SkeletonRows rows={6}/>}
        {data && items.length === 0 && <div className="card-pad faint" style={{textAlign:"center"}}>{onlyUnread ? "อ่านครบทุกฉบับแล้ว" : kw ? "ไม่พบหนังสือที่ตรงกับคำค้น" : "ยังไม่มีหนังสือเวียน"}</div>}
        {items.map(c => (
          <div key={c.id} onClick={() => open(c.id)} className="vcenter between"
            style={{gap:12,padding:"14px 18px",borderBottom:"1px solid var(--line)",cursor:"pointer",background:c.my_read_at ? "transparent" : "var(--surface-2)"}}>
            <div className="vcenter" style={{gap:12,minWidth:0}}>
              <span style={{width:8,height:8,borderRadius:"50%",flexShrink:0,background:c.my_read_at ? "transparent" : "var(--maroon)"}}/>
              <div style={{minWidth:0}}>
                <div className="vcenter" style={{gap:8}}>
                  <span style={{fontWeight:c.my_read_at ? 500 : 700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.subject}</span>
                  {prioBadge(c.priority)}
                  {c.case_id && <span className="badge badge-maroon" style={{fontSize:11}}>สำนวน {c.case_id}</span>}
                </div>
                <div className="tiny faint">
                  {c.orig_doc_no && <><span className="orig-no" title="เลขหนังสือเดิม">{c.orig_doc_no}</span>{' · '}</>}{[c.channel, c.agency].filter(Boolean).join(' · ')}{(c.channel || c.agency) ? ' · ' : ''}
                  เวียนโดย {c.created_by_name || '—'} · {fmt(c.created_at)}
                </div>
              </div>
            </div>
            <div className="vcenter tiny faint" style={{gap:12,flexShrink:0}}>
              {(Number(c.file_count) + Number(c.case_file_count || 0)) > 0 && <span className="vcenter" style={{gap:4}}><Icon name="file" style={{width:13,height:13}}/>{Number(c.file_count) + Number(c.case_file_count || 0)}</span>}
              <span title="จำนวนผู้อ่าน" className="vcenter" style={{gap:4}}><Icon name="eye" style={{width:13,height:13}}/>{c.read_count}/{data.recipients}</span>
              {loadingId === c.id && <span>…</span>}
            </div>
          </div>
        ))}
      </div>

      {detail && (
        <div className="overlay">
          <div className="modal" style={{maxWidth:720}}>
            <div className="modal-h">
              <div className="vcenter" style={{gap:8,minWidth:0}}><Icon name="send" style={{width:18,height:18,color:'var(--maroon)',flexShrink:0}}/>
                <h3 style={{fontSize:17}}>หนังสือเวียน</h3></div>
              <button className="icon-btn" onClick={()=>setDetail(null)}><Icon name="x"/></button>
            </div>
            <div className="modal-b" style={{display:"flex",flexDirection:"column",gap:14}}>
              <div>
                <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}><h2 style={{fontSize:19,margin:0}}>{detail.subject}</h2>{prioBadge(detail.priority)}</div>
                <div className="tiny faint" style={{marginTop:4}}>เวียนโดย {detail.created_by_name || '—'} · {fmt(detail.created_at)}</div>
              </div>
              {(detail.channel || detail.agency || detail.orig_doc_no) && (
                <table className="table" style={{fontSize:14}}><tbody>
                  {detail.orig_doc_no && <tr><td className="muted" style={{width:'34%'}}>เลขหนังสือเดิม</td><td>{detail.orig_doc_no}</td></tr>}
                  {detail.channel && <tr><td className="muted" style={{width:'34%'}}>หน่วยงานที่ส่ง</td><td>{detail.channel}</td></tr>}
                  {detail.agency && <tr><td className="muted">หน่วยงาน/สถานศึกษาที่เกี่ยวข้อง</td><td>{detail.agency}</td></tr>}
                </tbody></table>
              )}
              {detail.case && (
                <div className="vcenter between" style={{gap:10,padding:"10px 12px",background:"var(--surface-2)",borderRadius:8}}>
                  <div className="sm">เวียนจากสำนวน <b className="code">{detail.case.id}</b></div>
                  {openCase && <button className="btn btn-outline btn-sm" onClick={()=>{ setDetail(null); openCase(detail.case.id); }}>
                    <Icon name="eye" style={{width:14,height:14}}/> เปิดดูสำนวน</button>}
                </div>
              )}
              {detail.detail && <div style={{whiteSpace:"pre-wrap",lineHeight:1.7,wordBreak:"break-word"}}>{detail.detail}</div>}
              <div>
                {(() => { const all = [...detail.files.map(f => ({...f, kind:'circular'})), ...((detail.case && detail.case.files) || []).map(f => ({...f, kind:'case'}))];
                return <>
                <div className="sm" style={{fontWeight:600,marginBottom:6}}>ไฟล์แนบ ({all.length})</div>
                {all.length === 0 && <div className="faint sm">ไม่มีไฟล์แนบ</div>}
                {all.map(f => {
                  const url = (window.__APP_BASE__ || '') + '/api/file.php?' + f.kind + '=' + encodeURIComponent(f.sn);
                  return (
                    <div key={f.kind + f.id} className="vcenter between" style={{gap:8,padding:"8px 10px",border:"1px solid var(--line)",borderRadius:8,marginBottom:6}}>
                      <div className="vcenter" style={{gap:8,minWidth:0}}><Icon name="file" style={{width:16,height:16,color:"var(--maroon)",flexShrink:0}}/>
                        <span className="sm" style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{f.n}</span><span className="tiny faint">{f.s}</span></div>
                      <div className="vcenter" style={{gap:4}}>
                        <a className="icon-btn" style={{width:30,height:30}} title="เปิดดู" href={url + '&inline=1'} target="_blank" rel="noopener"><Icon name="eye" style={{width:14,height:14}}/></a>
                        <a className="icon-btn" style={{width:30,height:30}} title="ดาวน์โหลด" href={url}><Icon name="download" style={{width:14,height:14}}/></a>
                      </div>
                    </div>
                  );
                })}
                </>; })()}
              </div>
              <details>
                <summary className="sm" style={{cursor:"pointer",fontWeight:600}}>ผู้อ่านแล้ว {detail.readers.length}/{detail.recipients} คน</summary>
                <div style={{marginTop:8,display:"flex",flexWrap:"wrap",gap:6}}>
                  {detail.readers.map(r => <span key={r.id} className="badge" title={fmt(r.read_at)}>{r.display_name}</span>)}
                </div>
              </details>
            </div>
            <div className="modal-f">
              {detail.can_delete && <button className="btn btn-ghost" style={{color:"var(--danger)",marginRight:"auto"}} onClick={()=>remove(detail)}><Icon name="trash" style={{width:14,height:14}}/> ลบ</button>}
              <button className="btn btn-primary" onClick={()=>setDetail(null)}>ปิด</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function VaultPage({ cases: propCases, role, openCase, refresh }) {
  // หัวหน้าธุรการ: สืบค้นได้ทุกสำนวน (รายการหลักของหัวหน้าธุรการมีเฉพาะsubjectรอเกษียน/เสร็จแล้ว)
  const allScope = role === "head_secretary";
  const [allCases, setAllCases] = useState(null);
  // โหลดรายการใหม่ทุกครั้งที่เปิดหน้า (เช่น เพิ่งนำเข้าsubjectจากหน้าอื่น)
  useEffect(() => {
    if (allScope) api.getCases({ scope: "all" }).then(setAllCases).catch(() => setAllCases([]));
    else refresh && refresh();
  }, []);
  const cases = allScope ? (allCases || []) : propCases;
  const [q, setQ] = useState("");
  const [src, setSrc] = useState("all");
  const [st, setSt]   = useState("all");
  const kw = q.trim().toLowerCase();
  const match = c => (src === "all" || caseSource(c) === src) && (st === "all" || c.status === st) &&
    (!kw || [c.id, c.subject, c.reg, c.reg_number, c.orig_doc_no, c.agency, c.complainant, c.channel].some(v => (v || "").toLowerCase().includes(kw)));
  const stOpts = [["all","ทุกสถานะ"],["received","รับsubject"],["screening","คัดกรอง"],["assigned","มอบหมายแล้ว"],["investigating","สอบสวน"],["reporting","รายงานผล"],["closed","เสร็จสิ้น"]];
  // สำนวนที่ยังไม่มีไฟล์แนบก็แสดงด้วย (1 แถว) เพื่อให้เห็นทุกสำนวนในคลัง
  const rows = cases.filter(match).flatMap(c => (c.files && c.files.length)
    ? c.files.map(f => ({...f, cid:c.id, subject:c.subject}))
    : [{ n:null, cid:c.id, subject:c.subject, c:c.cls, s:"" }]);
  return (
    <div className="fade-in">
      <PageHead title="คลังสำนวน & ไฟล์" sub="เอกสารและหลักฐานทั้งหมด จัดชั้นความลับและตรวจสอบสิทธิ์ก่อนเข้าถึง"
        info="ไฟล์ทุกชิ้นเก็บนอก web root · สแกนไวรัส · การดาวน์โหลดถูกบันทึกใน Audit log"/>
      <div className="fbar" style={{marginBottom:12}}>
        <div className="fbar-search" style={{flex:'0 1 320px'}}>
          <Icon name="search"/>
          <input className="input" placeholder="ค้นหารหัส / เลขรับ / หัวข้อ / หน่วยงาน / ผู้ร้อง…" value={q} onChange={e=>setQ(e.target.value)}/>
        </div>
        <select className="input" value={src} onChange={e=>setSrc(e.target.value)} title="ช่องทางที่รับsubject">
          {CASE_SOURCE_OPTS.map(([v,l]) => <option key={v} value={v}>{l} ({v==="all" ? cases.length : cases.filter(c=>caseSource(c)===v).length})</option>)}
        </select>
        <select className="input" value={st} onChange={e=>setSt(e.target.value)} title="สถานะ">
          {stOpts.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {allScope && allCases === null && <span className="faint sm">กำลังโหลด…</span>}
        <span className="fbar-meta">{cases.filter(match).length} สำนวน · {rows.filter(r => r.n).length} ไฟล์</span>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>ไฟล์</th><th>สำนวน</th><th>ชั้นความลับ</th><th>ขนาด</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={5} className="faint" style={{textAlign:"center",padding:"28px 12px"}}>{kw ? "ไม่พบสำนวนที่ตรงกับคำค้น" : "ยังไม่มีสำนวนในความรับผิดชอบ"}</td></tr>
              )}
              {rows.map((f,i) => (
                <tr key={i} onClick={() => openCase(f.cid)}>
                  <td>{f.n
                    ? <div className="vcenter"><Icon name="file" style={{width:18,height:18,color:"var(--maroon)"}}/><span style={{fontWeight:500}}>{f.n}</span></div>
                    : <span className="faint sm">— ไม่มีไฟล์แนบ —</span>}</td>
                  <td><div className="code sm">{f.cid}</div><div className="faint tiny" style={{maxWidth:240,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{f.subject}</div></td>
                  <td><span className={"badge " + (CLASS[f.c]||CLASS.public).c}><Icon name="lock" style={{width:11,height:11}}/> {(CLASS[f.c]||CLASS.public).l}</span></td>
                  <td className="sm muted tnum">{f.s}</td>
                  <td>{f.n && <div className="vcenter" style={{gap:6}}><button className="icon-btn" style={{width:30,height:30}} onClick={e=>e.stopPropagation()}><Icon name="eye" style={{width:15,height:15}}/></button><button className="icon-btn" style={{width:30,height:30}} onClick={e=>e.stopPropagation()}><Icon name="download" style={{width:15,height:15}}/></button></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- ศูนย์รายงาน ---------------- */
/* ---- helper: แปลงวันที่ พ.ศ. ---- */
function reportThaiDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('th-TH', { day:'numeric', month:'long', year:'numeric' });
}

/* ---- เปิดหน้าต่างพิมพ์รายงาน A4 1 หน้า ---- */
function printReportA4(title, bodyHtml) {
  const today = new Date().toLocaleDateString('th-TH', { day:'numeric', month:'long', year:'numeric' });
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) { alert('กรุณาอนุญาต popup เพื่อพิมพ์รายงาน'); return; }
  w.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "TH Sarabun New","Sarabun","Tahoma",sans-serif; color:#1a1a1a; margin:0; font-size:13px; line-height:1.5; }
    .wm { position:fixed; top:42%; left:50%; transform:translate(-50%,-50%) rotate(-30deg); font-size:120px; color:rgba(122,30,46,.06); font-weight:700; z-index:0; pointer-events:none; }
    .hd { text-align:center; border-bottom:2px solid #7a1e2e; padding-bottom:10px; margin-bottom:14px; position:relative; z-index:1; }
    .hd h1 { font-size:20px; margin:0; color:#7a1e2e; }
    .hd .sub { font-size:13px; color:#444; margin-top:2px; }
    .meta { display:flex; justify-content:space-between; font-size:12px; color:#555; margin-bottom:12px; position:relative; z-index:1; }
    h2.sec { font-size:15px; color:#7a1e2e; margin:14px 0 6px; border-left:4px solid #7a1e2e; padding-left:8px; position:relative; z-index:1; }
    table { width:100%; border-collapse:collapse; margin:4px 0 8px; position:relative; z-index:1; }
    th,td { border:1px solid #ccc; padding:4px 8px; text-align:left; font-size:12px; }
    th { background:#f3ecec; color:#7a1e2e; font-weight:600; }
    td.num, th.num { text-align:right; }
    .cards { display:flex; gap:8px; margin:6px 0 10px; position:relative; z-index:1; }
    .kpi { flex:1; border:1px solid #ddd; border-radius:6px; padding:8px 10px; text-align:center; }
    .kpi .n { font-size:22px; font-weight:700; color:#7a1e2e; }
    .kpi .l { font-size:11px; color:#666; }
    .ft { position:fixed; bottom:6mm; left:16mm; right:16mm; font-size:10px; color:#999; display:flex; justify-content:space-between; border-top:1px solid #eee; padding-top:4px; }
    .pill { display:inline-block; padding:1px 7px; border-radius:9px; font-size:11px; }
    .g{background:#e6f4ea;color:#1a7f37}.a{background:#fdf2e0;color:#9a6700}.r{background:#fbe9e9;color:#b42318}
  </style></head><body>
    <div class="wm">สำเนา</div>
    <div class="hd"><h1>Office of the Vocational Education Commission</h1><div class="sub">งานนิติการ — ${title}</div></div>
    <div class="meta"><span>วันที่ออกรายงาน: ${today}</span><span>เอกสารภายใน</span></div>
    ${bodyHtml}
    <div class="ft"><span>Legal Affairs Management System Vocational Education Commission</span><span>${title} · ${today}</span></div>
    <script>window.onload=function(){setTimeout(function(){window.print();},250);};<\/script>
  </body></html>`);
  w.document.close();
}

/* ---- ดาวน์โหลด CSV ---- */
function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(c => {
    const s = String(c ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  }).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}

function ReportCenter({ role }) {
  const [cases, setCases] = useState(null);
  const [audit, setAudit] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.getCases().then(setCases).catch(e=>setErr(e.message));
    api.getAuditReport().then(setAudit).catch(()=>{});
  }, []);

  const trackLabel = (t) => (TRACKS[t]?.label) || t || 'ไม่ระบุ';
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[m]));

  // ── คำนวณสรุป ──
  const buildStats = () => {
    const all = cases || [];
    const now = new Date();
    const ym = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0');
    const inMonth = (c) => (c.received || '').slice(0,7) === ym;
    const open = (c) => !['closed','rejected'].includes(c.status);
    return {
      total: all.length,
      monthNew: all.filter(inMonth).length,
      open: all.filter(open).length,
      closed: all.filter(c=>c.status==='closed').length,
      overdue: all.filter(c=>open(c) && c.sla==='r').length,
      amber: all.filter(c=>open(c) && c.sla==='a').length,
      byTrack: Object.keys(TRACKS).map(t => ({
        t, label: TRACKS[t].label,
        total: all.filter(c=>c.track===t).length,
        open:  all.filter(c=>c.track===t && open(c)).length,
        closed:all.filter(c=>c.track===t && c.status==='closed').length,
      })),
      byStatus: Object.keys(STATUS).map(s => ({ s, label: STATUS[s].label, n: all.filter(c=>c.status===s).length })).filter(x=>x.n>0),
      pending: all.filter(open).sort((a,b)=>{
        const rank = {r:0,a:1,g:2};
        if ((rank[a.sla]??3)!==(rank[b.sla]??3)) return (rank[a.sla]??3)-(rank[b.sla]??3);
        return (a.due||'9999').localeCompare(b.due||'9999');
      }),
    };
  };

  // ── รายงานประจำเดือน ──
  const monthlyHtml = () => {
    const s = buildStats();
    const monthName = new Date().toLocaleDateString('th-TH', { month:'long', year:'numeric' });
    return `
      <h2 class="sec">ภาพรวมประจำเดือน ${monthName}</h2>
      <div class="cards">
        <div class="kpi"><div class="n">${s.monthNew}</div><div class="l">รับเข้าใหม่ (เดือนนี้)</div></div>
        <div class="kpi"><div class="n">${s.open}</div><div class="l">อยู่ระหว่างดำเนินการ</div></div>
        <div class="kpi"><div class="n">${s.closed}</div><div class="l">เสร็จสิ้น (สะสม)</div></div>
        <div class="kpi"><div class="n">${s.overdue}</div><div class="l">เกินกำหนด</div></div>
      </div>
      <h2 class="sec">แยกตามสายงาน</h2>
      <table><thead><tr><th>สายงาน</th><th class="num">ทั้งหมด</th><th class="num">กำลังดำเนินการ</th><th class="num">เสร็จสิ้น</th></tr></thead><tbody>
        ${s.byTrack.map(r=>`<tr><td>${esc(r.label)}</td><td class="num">${r.total}</td><td class="num">${r.open}</td><td class="num">${r.closed}</td></tr>`).join('')}
      </tbody></table>
      <h2 class="sec">แยกตามสถานะ</h2>
      <table><thead><tr><th>สถานะ</th><th class="num">จำนวน</th></tr></thead><tbody>
        ${s.byStatus.map(r=>`<tr><td>${esc(r.label)}</td><td class="num">${r.n}</td></tr>`).join('')}
      </tbody></table>`;
  };

  // ── รายงานรายไตรมาส ──
  const quarterlyHtml = () => {
    const s = buildStats();
    const q = Math.floor(new Date().getMonth()/3)+1;
    const slaTotal = s.overdue + s.amber + (s.open - s.overdue - s.amber);
    const pct = (n) => slaTotal ? Math.round(n/slaTotal*100) : 0;
    return `
      <h2 class="sec">สรุปผลการดำเนินงาน ไตรมาสที่ ${q}/${new Date().getFullYear()+543}</h2>
      <div class="cards">
        <div class="kpi"><div class="n">${s.total}</div><div class="l">subjectทั้งหมด</div></div>
        <div class="kpi"><div class="n">${s.closed}</div><div class="l">เสร็จสิ้น</div></div>
        <div class="kpi"><div class="n">${s.total? Math.round(s.closed/s.total*100):0}%</div><div class="l">อัตราเสร็จสิ้น</div></div>
      </div>
      <h2 class="sec">เปรียบเทียบตามสายงาน</h2>
      <table><thead><tr><th>สายงาน</th><th class="num">ทั้งหมด</th><th class="num">เสร็จสิ้น</th><th class="num">% เสร็จสิ้น</th></tr></thead><tbody>
        ${s.byTrack.map(r=>`<tr><td>${esc(r.label)}</td><td class="num">${r.total}</td><td class="num">${r.closed}</td><td class="num">${r.total?Math.round(r.closed/r.total*100):0}%</td></tr>`).join('')}
      </tbody></table>
      <h2 class="sec">สถานะ SLA (subjectที่กำลังดำเนินการ)</h2>
      <table><thead><tr><th>ระดับ</th><th class="num">จำนวน</th><th class="num">สัดส่วน</th></tr></thead><tbody>
        <tr><td><span class="pill r">เกินกำหนด</span></td><td class="num">${s.overdue}</td><td class="num">${pct(s.overdue)}%</td></tr>
        <tr><td><span class="pill a">ใกล้ครบกำหนด</span></td><td class="num">${s.amber}</td><td class="num">${pct(s.amber)}%</td></tr>
        <tr><td><span class="pill g">ตามกำหนด</span></td><td class="num">${s.open - s.overdue - s.amber}</td><td class="num">${pct(s.open - s.overdue - s.amber)}%</td></tr>
      </tbody></table>`;
  };

  // ── รายการsubjectคงค้าง ──
  const pendingHtml = () => {
    const s = buildStats();
    const rows = s.pending.slice(0, 22); // จำกัดให้พอดี 1 หน้า A4
    const slaPill = (v) => v==='r'?'<span class="pill r">เกิน</span>':v==='a'?'<span class="pill a">ใกล้ครบ</span>':'<span class="pill g">ปกติ</span>';
    return `
      <h2 class="sec">subjectคงค้าง ${s.open} subject (เกินกำหนด ${s.overdue} · ใกล้ครบ ${s.amber})</h2>
      <table><thead><tr><th>รหัส</th><th>subject</th><th>สายงาน</th><th>สถานะ</th><th>ครบกำหนด</th><th>SLA</th></tr></thead><tbody>
        ${rows.map(c=>`<tr>
          <td>${esc(c.id)}</td>
          <td>${esc((c.subject||'').slice(0,42))}</td>
          <td>${esc(trackLabel(c.track))}</td>
          <td>${esc(STATUS[c.status]?.label||c.status)}</td>
          <td>${c.due?reportThaiDate(c.due):'—'}</td>
          <td>${slaPill(c.sla)}</td>
        </tr>`).join('')}
      </tbody></table>
      ${s.pending.length>22?`<p style="font-size:11px;color:#888">* แสดง 22 จากทั้งหมด ${s.pending.length} subject (เรียงตามความเสี่ยง) — ดูทั้งหมดในระบบหรือไฟล์ CSV</p>`:''}`;
  };

  // ── Audit & PDPA ──
  const auditHtml = () => {
    if (!audit) return '<p>ไม่สามารถโหลดข้อมูล audit ได้</p>';
    const actLabel = { view_case:'เปิดดูสำนวน', update_case:'แก้ไขสำนวน', create_case:'สร้างสำนวน', login:'เข้าสู่ระบบ',
      event_update:'อัปเดตขั้นตอน', event_create:'สร้างขั้นตอน', approve_proposal:'อนุมัติข้อเสนอ', propose_case:'เสนอมอบหมาย',
      case_closed:'Close subject', case_reopen:'เClose subjectใหม่' };
    return `
      <h2 class="sec">สรุปการเข้าถึงข้อมูล (30 วันล่าสุด)</h2>
      <div class="cards">
        <div class="kpi"><div class="n">${audit.total}</div><div class="l">เหตุการณ์ทั้งหมด</div></div>
        <div class="kpi"><div class="n">${audit.pdpa.total_cases}</div><div class="l">สำนวนในระบบ</div></div>
        <div class="kpi"><div class="n">${audit.pdpa.anon_cases}</div><div class="l">ปกปิดชื่อผู้ร้อง</div></div>
        <div class="kpi"><div class="n">${audit.pdpa.classified_cases}</div><div class="l">ชั้นความลับ</div></div>
      </div>
      <h2 class="sec">กิจกรรมแยกตามประเภท</h2>
      <table><thead><tr><th>ประเภทเหตุการณ์</th><th class="num">จำนวนครั้ง</th></tr></thead><tbody>
        ${audit.by_action.map(r=>`<tr><td>${esc(actLabel[r.action]||r.action)}</td><td class="num">${r.n}</td></tr>`).join('')}
      </tbody></table>
      <h2 class="sec">ผู้ใช้ที่มีกิจกรรมสูงสุด</h2>
      <table><thead><tr><th>ผู้ใช้</th><th class="num">จำนวนครั้ง</th></tr></thead><tbody>
        ${audit.top_users.map(r=>`<tr><td>${esc(r.name)}</td><td class="num">${r.n}</td></tr>`).join('')}
      </tbody></table>
      <p style="font-size:11px;color:#888">* สอดคล้องตาม พ.ร.บ.Personal Data Protection (PDPA) — บันทึกการเข้าถึงเพื่อการตรวจสอบ</p>`;
  };

  // ── CSV ──
  const monthlyCSV = () => { const s=buildStats(); return [['สายงาน','ทั้งหมด','กำลังดำเนินการ','เสร็จสิ้น'],...s.byTrack.map(r=>[r.label,r.total,r.open,r.closed])]; };
  const pendingCSV = () => { const s=buildStats(); return [['รหัส','subject','สายงาน','สถานะ','ครบกำหนด','SLA'],...s.pending.map(c=>[c.id,c.subject,trackLabel(c.track),STATUS[c.status]?.label||c.status,c.due||'',c.sla||''])]; };

  const reports = [
    {ic:"calendar", t:"รายงานประจำเดือน",    d:"สรุปsubjectรับเข้า ดำเนินการ และเสร็จสิ้น รายเดือน พร้อมสถานะ SLA", html:monthlyHtml, csv:monthlyCSV},
    {ic:"chart",    t:"รายงานรายไตรมาส",     d:"ภาพรวมผลการดำเนินงานเชิงเปรียบเทียบ แยกตามสายงานและกลุ่มงาน", html:quarterlyHtml, csv:monthlyCSV},
    {ic:"alert",    t:"รายการsubjectคงค้าง",   d:"subjectที่ยังไม่แล้วเสร็จ เรียงตามความเสี่ยงเกินกำหนด", html:pendingHtml, csv:pendingCSV},
    {ic:"shield",   t:"รายงาน Audit & PDPA", d:"ประวัติการเข้าถึงข้อมูลและไฟล์ การจัดการข้อมูลส่วนบุคคล", html:auditHtml, csv:null},
  ];

  const ready = cases !== null;

  return (
    <div className="fade-in">
      <PageHead title={["dir_admin","secretary","deputy_secretary"].includes(role)?"รายงานผู้บริหาร":"ศูนย์รายงาน"} sub="ออกรายงานราชการ พร้อมหัวกระดาษ ลายน้ำ 'สำเนา' พิมพ์ลงกระดาษ A4 ได้ 1 หน้า"/>
      {err && <div className="notice notice-danger" style={{marginBottom:12}}>{err}</div>}
      <div className="grid" style={{gridTemplateColumns:"repeat(2,1fr)"}}>
        {reports.map((r,i) => (
          <div key={i} className="card card-pad" style={{display:"flex",gap:16,alignItems:"flex-start"}}>
            <div className="fi" style={{width:46,height:46,borderRadius:12,background:"var(--maroon-50)",color:"var(--maroon)",display:"grid",placeItems:"center",flex:"none"}}><Icon name={r.ic} style={{width:22,height:22}}/></div>
            <div style={{flex:1}}>
              <h3 style={{fontSize:16}}>{r.t}</h3>
              <p className="muted sm" style={{margin:"6px 0 14px"}}>{r.d}</p>
              <div className="row" style={{gap:8}}>
                <button className="btn btn-outline btn-sm" disabled={!ready}
                  onClick={()=>printReportA4(r.t, r.html())}>
                  <Icon name="download" style={{width:15,height:15}}/> {ready?'พิมพ์ / PDF':'กำลังโหลด…'}
                </button>
                {r.csv && <button className="btn btn-outline btn-sm" disabled={!ready}
                  onClick={()=>downloadCSV(r.t+'.csv', r.csv())}>
                  <Icon name="download" style={{width:15,height:15}}/> CSV
                </button>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Todo list (Admin) ---------------- */
function formatDuration(createdAt, completedAt) {
  const diff = Math.max(0, Math.round((new Date(completedAt) - new Date(createdAt)) / 60000));
  if (diff < 60) return diff + ' นาที';
  const h = Math.floor(diff / 60), m = diff % 60;
  if (h < 24) return h + ' ชั่วโมง' + (m ? ' ' + m + ' นาที' : '');
  const d = Math.floor(h / 24), hr = h % 24;
  return d + ' วัน' + (hr ? ' ' + hr + ' ชั่วโมง' : '');
}

function fmtDt(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleDateString('th-TH', { year:'numeric', month:'short', day:'numeric' })
       + ' ' + d.toLocaleTimeString('th-TH', { hour:'2-digit', minute:'2-digit' });
}

function TodoItem({ todo, onToggle, onDelete, onEdit }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(todo.title);
  const [editDetail, setEditDetail] = useState(todo.detail || '');

  const toggle = async () => {
    setBusy(true);
    await onToggle(todo).catch(() => {});
    setBusy(false);
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    await onEdit(todo.id, { title: editTitle.trim(), detail: editDetail.trim() });
    setEditing(false);
  };

  return (
    <div className="card" style={{padding:"14px 16px",display:"flex",gap:12,alignItems:"flex-start",opacity:todo.done ? .72 : 1,transition:"opacity .2s"}}>
      <button onClick={toggle} disabled={busy} aria-label={todo.done ? "ยังไม่เสร็จ" : "ทำเสร็จแล้ว"}
        style={{flexShrink:0,marginTop:2,width:20,height:20,borderRadius:5,border:"2px solid " + (todo.done ? "var(--ok)" : "var(--line)"),
          background:todo.done ? "var(--ok)" : "transparent",color:"#fff",cursor:"pointer",display:"grid",placeItems:"center",padding:0,transition:"all .18s"}}>
        {todo.done && <Icon name="check" style={{width:11,height:11}}/>}
      </button>

      <div style={{flex:1,minWidth:0}}>
        {editing ? (
          <form onSubmit={saveEdit} style={{display:"flex",flexDirection:"column",gap:8}}>
            <input className="input" value={editTitle} onChange={e=>setEditTitle(e.target.value)} autoFocus required
              style={{fontWeight:600,fontSize:15}}/>
            <textarea className="input" value={editDetail} onChange={e=>setEditDetail(e.target.value)} rows={2}
              placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" style={{resize:"vertical",fontSize:13}}/>
            <div className="vcenter" style={{gap:8}}>
              <button type="submit" className="btn btn-primary btn-sm">บันทึก</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setEditing(false)}>ยกเลิก</button>
            </div>
          </form>
        ) : (
          <>
            <div className="vcenter" style={{gap:8,flexWrap:"wrap"}}>
              <span style={{fontWeight:600,fontSize:15,textDecoration:todo.done ? "line-through" : "none",color:todo.done ? "var(--ink-3)" : "var(--ink)"}}>{todo.title}</span>
              {todo.detail && (
                <button className="btn btn-ghost btn-sm" style={{padding:"0 6px",height:22,fontSize:12}} onClick={()=>setExpanded(v=>!v)}>
                  {expanded ? "ซ่อน" : "รายละเอียด"}
                </button>
              )}
            </div>
            {todo.detail && expanded && (
              <p className="sm muted" style={{margin:"6px 0 0",whiteSpace:"pre-wrap",lineHeight:1.7}}>{todo.detail}</p>
            )}
            <div className="vcenter" style={{gap:12,marginTop:6,flexWrap:"wrap"}}>
              <span className="tiny faint vcenter" style={{gap:4}}><Icon name="plus" style={{width:11,height:11}}/>เพิ่ม {fmtDt(todo.created_at)}</span>
              {todo.done && todo.completed_at && (
                <>
                  <span className="tiny faint vcenter" style={{gap:4,color:"var(--ok)"}}><Icon name="check" style={{width:11,height:11}}/>เสร็จ {fmtDt(todo.completed_at)}</span>
                  <span className="tiny badge badge-ok" style={{padding:"1px 7px"}}>ใช้เวลา {formatDuration(todo.created_at, todo.completed_at)}</span>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {!editing && (
        <div className="vcenter" style={{gap:4,flexShrink:0}}>
          <button className="icon-btn" style={{width:28,height:28}} title="แก้ไข" onClick={()=>{ setEditing(true); setEditTitle(todo.title); setEditDetail(todo.detail||''); }}>
            <Icon name="edit" style={{width:14,height:14}}/>
          </button>
          <button className="icon-btn" style={{width:28,height:28,color:"var(--danger)"}} title="ลบ"
            onClick={()=>{ if(confirm('ลบรายการ "' + todo.title + '" ออกจากรายการหรือไม่?')) onDelete(todo.id); }}>
            <Icon name="x" style={{width:14,height:14}}/>
          </button>
        </div>
      )}
    </div>
  );
}

function TodoPage() {
  const [todos,   setTodos]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter,  setFilter]  = useState('pending');
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle,  setNewTitle]  = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.listTodos().then(setTodos).catch(e=>setErr(e.message)).finally(()=>setLoading(false));
  }, []);

  const addTodo = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAdding(true); setErr('');
    try {
      const created = await api.createTodo({ title: newTitle.trim(), detail: newDetail.trim() });
      setTodos(ts => [created, ...ts]);
      setNewTitle(''); setNewDetail(''); setShowAdd(false);
      setFilter('pending');
    } catch(e) { setErr(e.message); }
    setAdding(false);
  };

  const toggleDone = async (todo) => {
    const updated = await api.patchTodo(todo.id, { done: !todo.done });
    setTodos(ts => ts.map(t => t.id === todo.id ? updated : t));
  };

  const editTodo = async (id, patch) => {
    const updated = await api.patchTodo(id, patch);
    setTodos(ts => ts.map(t => t.id === id ? updated : t));
  };

  const deleteTodo = async (id) => {
    await api.deleteTodo(id).catch(() => {});
    setTodos(ts => ts.filter(t => t.id !== id));
  };

  const counts = {
    all:     todos.length,
    pending: todos.filter(t=>!t.done).length,
    done:    todos.filter(t=>!!t.done).length,
  };
  const filtered = todos.filter(t =>
    filter === 'all' ? true : filter === 'done' ? !!t.done : !t.done
  );

  return (
    <div className="fade-in" style={{maxWidth:760}}>
      <PageHead title="รายการที่ต้องทำ" sub="บันทึกงานที่ต้องดำเนินการ และติดตามเวลาที่ใช้">
        <button className="btn btn-primary btn-sm" onClick={()=>setShowAdd(v=>!v)}>
          <Icon name="plus" style={{width:15,height:15}}/> เพิ่มรายการ
        </button>
      </PageHead>

      {err && <div className="notice notice-err" style={{marginBottom:16}}><Icon name="alert"/><div>{err}</div></div>}

      {showAdd && (
        <div className="card card-pad" style={{marginBottom:16}}>
          <form onSubmit={addTodo} style={{display:"flex",flexDirection:"column",gap:10}}>
            <div className="field">
              <label>ชื่องาน <span className="req">*</span></label>
              <input className="input" value={newTitle} onChange={e=>setNewTitle(e.target.value)} placeholder="ระบุชื่องานที่ต้องทำ" autoFocus required/>
            </div>
            <div className="field">
              <label>รายละเอียด</label>
              <textarea className="input" value={newDetail} onChange={e=>setNewDetail(e.target.value)} rows={2}
                placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" style={{resize:"vertical"}}/>
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn-ghost" onClick={()=>{ setShowAdd(false); setNewTitle(''); setNewDetail(''); }}>ยกเลิก</button>
              <button type="submit" className="btn btn-primary" disabled={adding || !newTitle.trim()}>
                {adding ? <LoadingSpinner/> : <><Icon name="plus" style={{width:15,height:15}}/> เพิ่ม</>}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="vcenter" style={{gap:6,marginBottom:14,flexWrap:"wrap"}}>
        {[['pending','รอดำเนินการ'],['done','เสร็จแล้ว'],['all','ทั้งหมด']].map(([k,l])=>(
          <button key={k} onClick={()=>setFilter(k)}
            className={"btn btn-sm " + (filter===k ? "btn-primary" : "btn-ghost")}
            style={{padding:"4px 14px"}}>
            {l} <span className={"badge " + (filter===k?"badge-maroon":"")} style={{marginLeft:4,padding:"1px 6px",fontSize:11}}>{counts[k]}</span>
          </button>
        ))}
      </div>

      {loading ? <SkeletonRows rows={5}/> : filtered.length === 0 ? (
        <div className="card card-pad" style={{textAlign:"center",color:"var(--ink-3)",padding:"40px 24px"}}>
          <Icon name="checkCircle" style={{width:36,height:36,marginBottom:10,opacity:.35}}/>
          <div className="sm">{filter==='done' ? 'ยังไม่มีรายการที่เสร็จแล้ว' : filter==='pending' ? 'ไม่มีรายการที่รอดำเนินการ' : 'ยังไม่มีรายการ'}</div>
        </div>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {filtered.map(todo => (
            <TodoItem key={todo.id} todo={todo} onToggle={toggleDone} onDelete={deleteTodo} onEdit={editTodo}/>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Root ---------------- */
function App() {
  const [theme, setTheme] = useTheme();
  // ปิด overlay สลับบทบาท (จาก index.php) เมื่อ React mount + สไตล์พร้อมแล้ว
  useEffect(() => {
    const el = document.getElementById('role-switch-loader');
    if (el) el.style.display = 'none';
    try { sessionStorage.removeItem('__role_switching__'); } catch(e) {}
  }, []);
  const [user,  setUser]  = useState(window.__INITIAL_USER__ || null);
  const [screen, setScreen] = useState(
    window.__INITIAL_USER__ ? "admin" : "public"
  );
  const [pub, setPub] = useState(() => {
    if (!window.__INITIAL_USER__) {
      const v = new URLSearchParams(window.location.search).get('view');
      if (v === 'form' || v === 'track') return { view: v, params: null };
    }
    return { view: 'home', params: null };
  });

  const go = (view, params) => {
    if (view === "login") { setScreen("login"); return; }
    if (view === "admin") { setScreen("admin"); return; }
    setScreen("public"); setPub({ view, params: params||null });
    const base = (window.__APP_BASE__ || '').replace(/\/$/, '');
    const url = view === 'home' ? base + '/' : base + '/?view=' + view;
    history.pushState(null, '', url);
  };

  const handleLogin = (loggedUser) => {
    setUser(loggedUser);
    setScreen("admin");
  };

  const handleLogout = () => {
    setUser(null);
    setScreen("public");
    setPub({ view:"home", params:null });
  };

  return (
    <>
      {screen === "public" && <>
        <PubHeader go={go} active={pub.view} theme={theme} setTheme={setTheme}/>
        {pub.view === "home"  && <PublicHome go={go}/>}
        {pub.view === "form"  && <ComplaintForm go={go}/>}
        {pub.view === "track" && <TrackStatus go={go} preset={pub.params}/>}
      </>}
      {screen === "login" && <AdminLogin go={go} onLogin={handleLogin}/>}
      {screen === "admin" && user && user.must_change_password &&
        <ForceChangePassword user={user} onDone={() => setUser(u => ({ ...u, must_change_password: false }))} onLogout={handleLogout}/>}
      {screen === "admin" && user && !user.must_change_password && <AdminApp user={user} setUser={setUser} go={go} theme={theme} setTheme={setTheme} onLogout={handleLogout}/>}
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App/>);
