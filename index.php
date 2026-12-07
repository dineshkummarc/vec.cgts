<?php
date_default_timezone_set('Asia/Bangkok');

// ยังไม่ได้ติดตั้ง (ไม่มี config/db.php ซึ่ง installer เป็นผู้สร้าง) → ส่งไปหน้าติดตั้งอัตโนมัติ
if (!is_file(__DIR__ . '/config/db.php')) {
    header('Location: install.php', true, 302);
    exit;
}
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/config/timezone.php';
cgts_db_tz();
require_once __DIR__ . '/db/auto_migrate.php';
try { cgts_auto_migrate(getDB()); } catch (Throwable) {}

if (session_status() === PHP_SESSION_NONE) {
    session_name('vec_cgts_sess');
    session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
    session_start();
}

// เลขเวอร์ชันจากเวลา commit ล่าสุด รูปแบบ v0.yyMMddhhii
function appVersion(): ?string {
    // วิธีที่ 1: shell_exec (ใช้งานได้บนเซิร์ฟเวอร์จริง)
    if (function_exists('shell_exec')) {
        $out = @shell_exec('git -C ' . escapeshellarg(__DIR__) . ' log -1 --format=%ct 2>&1');
        if ($out !== null && ctype_digit(trim($out)))
            return 'v0.' . date('ymdHi', (int)trim($out));
    }
    // วิธีที่ 2: อ่านจาก .git/logs/HEAD โดยตรง (ทำงานได้แม้ shell_exec ถูก disable)
    $logFile = __DIR__ . '/.git/logs/HEAD';
    if (is_file($logFile)) {
        $lines = file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        $last  = end($lines);
        // format: <old> <new> <name> <email> <timestamp> <tz> <action> <msg>
        if ($last && preg_match('/>\s+(\d{10,})\s+[+-]\d{4}/', $last, $m))
            return 'v0.' . date('ymdHi', (int)$m[1]);
    }
    return null;
}

// ส่งข้อมูลผู้ใช้ปัจจุบันมาพร้อม HTML เพื่อลด round-trip
require_once __DIR__ . '/api/_security.php';
require_once __DIR__ . '/api/_upload.php';
$initialUser = null;
if (!empty($_SESSION['user_id'])) {
    // เซสชันที่ถูกระงับระยะไกล / บัญชีถูกปิด → ล้างทิ้ง แสดงหน้าสาธารณะ
    try {
        if (!sec_session_check(getDB())) { $_SESSION = []; session_regenerate_id(true); }
    } catch (Throwable) {}
}
if (!empty($_SESSION['user_id'])) {
    try {
        $db   = getDB();
        $stmt = $db->prepare('SELECT id, username, display_name, role, group_name, init, officer_id, can_manage_users, avatar_path FROM users WHERE id = ? AND active = 1');
        $stmt->execute([$_SESSION['user_id']]);
        $initialUser = $stmt->fetch() ?: null;
        if ($initialUser) {
            // ── รวบรวมบทบาทจากทุกแหล่ง แล้วเลือกบทบาทที่มีสิทธิ์สูงสุด ──
            //   (1) บทบาทส่วนตัว  (2) บทบาทของกลุ่มที่สังกัด (ทุกกลุ่ม)  (3) บทบาทหัวหน้ากลุ่มที่ได้รับแต่งตั้ง
            $ROLE_ORDER = ['officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin'];
            $candidates = [];
            if ($initialUser['role']) $candidates[] = $initialUser['role'];

            // (2) บทบาทของทุกกลุ่มที่ผู้ใช้สังกัด
            if (!empty($initialUser['group_name'])) {
                try {
                    $gr = $db->prepare("SELECT gr.role FROM group_roles gr JOIN `groups` g ON g.id = gr.group_id WHERE g.name = ?");
                    $gr->execute([$initialUser['group_name']]);
                    foreach ($gr->fetchAll(PDO::FETCH_COLUMN) as $r) { if ($r) $candidates[] = $r; }
                } catch (Throwable) {}
            }

            // (3) บทบาทหัวหน้ากลุ่ม (ถ้าได้รับแต่งตั้งเป็นหัวหน้ากลุ่มใด ๆ)
            $leaderGroup = null;
            try {
                $lg = $db->prepare('SELECT id, name, leader_role FROM `groups` WHERE leader_id = ? LIMIT 1');
                $lg->execute([$_SESSION['user_id']]);
                $leaderGroup = $lg->fetch() ?: null;
            } catch (Throwable) {
                // กรณียังไม่มีคอลัมน์ leader_role
                try {
                    $lg = $db->prepare('SELECT id, name FROM `groups` WHERE leader_id = ? LIMIT 1');
                    $lg->execute([$_SESSION['user_id']]);
                    $leaderGroup = $lg->fetch() ?: null;
                } catch (Throwable) { $leaderGroup = null; }
            }
            if ($leaderGroup && !empty($leaderGroup['leader_role'])) $candidates[] = $leaderGroup['leader_role'];
            // (3b) บทบาทเพิ่มเติมที่กำหนดให้ผู้ใช้โดยตรง + หัวหน้ากลุ่มอื่น ๆ (ถ้าเป็นหัวหน้ามากกว่า 1 กลุ่ม)
            foreach (user_extra_roles($db, (int)$initialUser['id']) as $r) $candidates[] = $r;
            try {
                $lr = $db->prepare('SELECT leader_role FROM `groups` WHERE leader_id = ? AND leader_role IS NOT NULL');
                $lr->execute([$_SESSION['user_id']]);
                foreach ($lr->fetchAll(PDO::FETCH_COLUMN) as $r) if ($r) $candidates[] = $r;
            } catch (Throwable) {}

            // รายการบทบาททั้งหมด (ไม่ซ้ำ) เรียงสิทธิ์สูง→ต่ำ
            $roleList = array_values(array_unique(array_filter($candidates, fn($c) => in_array($c, $ROLE_ORDER, true))));
            usort($roleList, fn($a, $b) => array_search($b, $ROLE_ORDER, true) - array_search($a, $ROLE_ORDER, true));
            if (!$roleList) $roleList = ['officer'];
            // ได้รับมอบหมายให้ทำหน้าที่แทนหัวหน้าธุรการ → เพิ่มบทบาทท้ายรายการ
            $roleList = hs_apply_delegation($db, (int)$initialUser['id'], $roleList);

            // บทบาทที่ใช้งานอยู่: เคารพที่ผู้ใช้เลือกไว้ (active_role) ถ้ายังอยู่ในสิทธิ์ ไม่งั้นใช้สูงสุด
            $activeRole = (!empty($_SESSION['active_role']) && in_array($_SESSION['active_role'], $roleList, true))
                ? $_SESSION['active_role'] : $roleList[0];

            $initialUser['role']  = $activeRole;
            $initialUser['roles'] = $roleList;
            // sync session ให้ API ใช้ตรงกัน
            $_SESSION['role']  = $activeRole;
            $_SESSION['roles'] = $roleList;

            $initialUser['can_manage_users']  = (bool)($initialUser['can_manage_users'] ?? false);
            $initialUser['is_impersonating']  = !empty($_SESSION['impersonator_id']);
            $mcp = false;
            if (!$initialUser['is_impersonating']) {
                try {
                    $mc = $db->prepare('SELECT must_change_password FROM users WHERE id = ?');
                    $mc->execute([$initialUser['id']]);
                    $mcp = (bool)$mc->fetchColumn();
                } catch (Throwable) {}
            }
            $initialUser['must_change_password'] = $mcp;
            $_SESSION['must_change_password'] = $initialUser['must_change_password'];
            $initialUser['leader_of_group']   = $leaderGroup ? ['id' => $leaderGroup['id'], 'name' => $leaderGroup['name']] : null;
            // กลุ่มทั้งหมดที่เป็นหัวหน้า + leader_role (ใช้แสดงชื่อกลุ่มto ท้ายบทบาทในตัวสลับ)
            try {
                $lgs = $db->prepare('SELECT name, leader_role FROM `groups` WHERE leader_id = ?');
                $lgs->execute([$_SESSION['user_id']]);
                $initialUser['leader_groups'] = $lgs->fetchAll() ?: [];
            } catch (Throwable) { $initialUser['leader_groups'] = []; }
            $initialUser['member_groups'] = user_member_groups($db, (int)$initialUser['id']);
            $initialUser['delegated_from'] = hs_delegators($db, (int)$initialUser['id']);
            $initialUser['can_delegate']   = hs_can_delegate($db, (int)$initialUser['id']);
            if ($initialUser['is_impersonating']) {
                $initialUser['impersonator_id']   = (int)$_SESSION['impersonator_id'];
                $initialUser['impersonator_name'] = $_SESSION['impersonator_name'] ?? '';
            }
        }
    } catch (Throwable) {}
}

// โหลดชื่อบทบาทจาก DB (fallback เป็น {} ถ้าตารางยังไม่มี)
$initialRoleLabels = [];
try {
    $db   = getDB();
    $rows = $db->query('SELECT role, label FROM role_labels')->fetchAll();
    foreach ($rows as $r) $initialRoleLabels[$r['role']] = $r['label'];
} catch (Throwable) {}

// ค่าตั้งระบบที่ทุกหน้าต้องใช้ (Admin แก้ได้ที่ "ตั้งค่าระบบ")
$initialAppSettings = ['office_name' => 'สำนักนิติการ'];
try {
    $on = getDB()->query("SELECT `value` FROM app_settings WHERE `key`='office_name'")->fetchColumn();
    if ($on) $initialAppSettings['office_name'] = $on;
} catch (Throwable) {}
try { $initialAppSettings['max_upload_bytes'] = upload_limit_bytes(); } catch (Throwable) {}

// ── Daily notification check (รันหลัง response ส่งไปแล้ว ไม่ทำให้หน้าช้า) ──
if ($initialUser) {
    $lockFile = __DIR__ . '/data/notif_last_run.txt';
    $today    = date('Y-m-d');
    $lastRun  = is_file($lockFile) ? trim(file_get_contents($lockFile)) : '';
    if ($lastRun !== $today) {
        // บันทึกวันนี้ก่อน (ป้องกัน request คู่ขนานรัน 2 ครั้ง)
        @file_put_contents($lockFile, $today);
        // ลงทะเบียน shutdown function — รันหลัง response flush แล้ว
        register_shutdown_function(function () {
            // ปล่อย session lock ก่อนเพื่อไม่บล็อก request ถัดไป
            if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
            // ignore abort เพื่อให้ทำงานto แม้ browser ปิด
            ignore_user_abort(true);
            // flush HTML ไปยัง client ก่อน
            if (function_exists('fastcgi_finish_request')) {
                fastcgi_finish_request();
            } else {
                ob_end_flush(); flush();
            }
            // รัน cron logic (define flag ให้ cron.php รู้ว่ามาจาก shutdown)
            try {
                define('CGTS_CRON_FROM_SHUTDOWN', true);
                require_once __DIR__ . '/api/cron.php';
            } catch (Throwable) {}
        });
    }
}
?>
<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Legal Affairs Management System · Vocational Education Commission</title>
<link rel="icon" type="image/svg+xml" href="assets/ovec-logo.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@300;400;500;600;700&family=Sarabun:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="styles.css?v=<?= @filemtime(__DIR__ . '/styles.css') ?: time() ?>">
</head>
<body>
<!-- หน้าจอโหลดเริ่มต้น — CSS inline เพื่อให้เคลื่อนไหวได้ทันทีก่อน styles.css / Babel -->
<style>
  #app-boot{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;font-family:'IBM Plex Sans Thai',sans-serif;color:#8C8084;animation:bootIn .9s cubic-bezier(.22,.61,.36,1) both}
  #app-boot .boot-mark{position:relative;width:88px;height:88px;display:flex;align-items:center;justify-content:center}
  #app-boot .boot-mark img{width:56px;height:56px;position:relative;z-index:1;animation:bootBreath 3.2s ease-in-out infinite}
  #app-boot .boot-mark::before{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(122,30,42,.16) 0%,rgba(122,30,42,0) 68%);animation:bootGlow 3.2s ease-in-out infinite}
  #app-boot .boot-ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(122,30,42,0) 0deg,rgba(122,30,42,0) 200deg,rgba(176,138,74,.85) 320deg,rgba(122,30,42,.9) 360deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 2px),#000 calc(100% - 1.5px));animation:bootSpin 2.4s cubic-bezier(.55,.15,.45,.85) infinite}
  #app-boot .boot-text{font-size:14px;letter-spacing:.04em;background:linear-gradient(90deg,#8C8084 0%,#8C8084 40%,#7A1E2A 50%,#8C8084 60%,#8C8084 100%);background-size:250% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:bootShimmer 2.8s linear infinite}
  #app-boot .boot-bar{width:120px;height:2px;border-radius:2px;background:rgba(122,30,42,.12);overflow:hidden;margin-top:-10px}
  #app-boot .boot-bar span{display:block;width:40%;height:100%;border-radius:2px;background:linear-gradient(90deg,transparent,#7A1E2A,transparent);animation:bootSlide 1.6s cubic-bezier(.65,0,.35,1) infinite}
  @keyframes bootIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  @keyframes bootBreath{0%,100%{transform:scale(1);opacity:.92}50%{transform:scale(1.04);opacity:1}}
  @keyframes bootGlow{0%,100%{transform:scale(.85);opacity:.6}50%{transform:scale(1.15);opacity:1}}
  @keyframes bootSpin{to{transform:rotate(360deg)}}
  @keyframes bootShimmer{from{background-position:100% 0}to{background-position:-150% 0}}
  @keyframes bootSlide{from{transform:translateX(-110%)}to{transform:translateX(280%)}}
  @media (prefers-color-scheme:dark){#app-boot{color:#A89DA0}}
  @media (prefers-reduced-motion:reduce){#app-boot,#app-boot *,#app-boot .boot-mark::before{animation:none!important}#app-boot .boot-text{-webkit-text-fill-color:#8C8084}}
</style>
<div id="root"><div id="app-boot">
  <div class="boot-mark"><span class="boot-ring"></span><img src="assets/ovec-logo.svg" alt=""></div>
  <div class="boot-text">กำลังโหลดระบบ…</div>
  <div class="boot-bar"><span></span></div>
</div></div>

<!-- overlay ระหว่างสลับบทบาท — inline style เพื่อให้แสดงทันทีตอนรีโหลด (ก่อน Babel/CSS) กัน FOUC -->
<div id="role-switch-loader" style="display:none;position:fixed;inset:0;z-index:100000;align-items:center;justify-content:center;background:rgba(20,10,12,.55);font-family:'Sarabun','TH Sarabun New',sans-serif">
  <div style="background:#fff;border-radius:16px;padding:30px 40px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.35)">
    <div class="rsl-dots" style="display:flex;gap:8px;justify-content:center;margin-bottom:16px"><span></span><span></span><span></span></div>
    <div style="font-size:16px;font-weight:700;color:#211619">กำลังสลับบทบาท</div>
    <div id="rsl-sub" style="font-size:13px;color:#8C8084;margin-top:4px">กรุณารอสักครู่</div>
  </div>
</div>
<style>
  #role-switch-loader .rsl-dots span{width:12px;height:12px;border-radius:50%;background:#7A1E2A;display:inline-block;animation:rslDot 1s ease-in-out infinite}
  #role-switch-loader .rsl-dots span:nth-child(2){animation-delay:.16s}
  #role-switch-loader .rsl-dots span:nth-child(3){animation-delay:.32s}
  @keyframes rslDot{0%,80%,100%{transform:scale(.5);opacity:.4}40%{transform:scale(1);opacity:1}}
</style>
<script>
(function(){ try {
  var lbl = sessionStorage.getItem('__role_switching__');
  if (lbl) {
    var sub = document.getElementById('rsl-sub');
    if (sub) sub.innerHTML = 'เปลี่ยนเป็น <b>' + lbl.replace(/[<>&]/g,'') + '</b> — กรุณารอสักครู่';
    var el = document.getElementById('role-switch-loader');
    if (el) el.style.display = 'flex';
  }
} catch(e){} })();
</script>

<!-- ข้อมูลผู้ใช้เริ่มต้น (server-injected) -->
<script>
window.__INITIAL_USER__  = <?= json_encode($initialUser,      JSON_UNESCAPED_UNICODE) ?>;
window.__ROLE_LABELS__   = <?= json_encode($initialRoleLabels, JSON_UNESCAPED_UNICODE) ?>;
window.__APP_SETTINGS__  = <?= json_encode($initialAppSettings, JSON_UNESCAPED_UNICODE) ?>;
window.__APP_BASE__      = <?= json_encode(rtrim(dirname($_SERVER['PHP_SELF']), '/\\'), JSON_UNESCAPED_UNICODE) ?>;
window.__APP_VERSION__   = <?= json_encode(appVersion(), JSON_UNESCAPED_UNICODE) ?>;
</script>

<script src="https://unpkg.com/react@18.3.1/umd/react.development.js"
        integrity="sha384-hD6/rw4ppMLGNu3tX5cjIb+uRZ7UkRJ6BPkLpg4hAu/6onKUg4lLsHAs9EBPT82L"
        crossorigin="anonymous"></script>
<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.development.js"
        integrity="sha384-u6aeetuaXnQ38mYT8rp6sbXaQe3NL9t+IBXmnYxwkUI2Hw4bsp2Wvmx4yRQF1uAm"
        crossorigin="anonymous"></script>
<?php
$jsxFiles = ['data','ai-assistant','signature','public','admin-officer','admin-directors','admin-users','admin-sla','admin-roles','admin-officers','admin-lookup','admin-exec','admin-case-tasks','admin-calendar','admin-groups','app'];
$jsxList  = array_map(fn($f) => ['n' => $f, 'v' => (string)@filemtime(__DIR__ . "/{$f}.jsx")], $jsxFiles);
?>
<!--
  ตัวโหลด JSX: แปลงด้วย Babel ครั้งเดียวแล้วเก็บผลไว้ใน IndexedDB (key = ชื่อไฟล์, ตรวจด้วย filemtime)
  รีเฟรชครั้งถัดไปไม่ต้องโหลด/รัน Babel เลย — Babel จะถูกโหลดเฉพาะเมื่อมีไฟล์ที่เปลี่ยน
  ใช้ preset 'react' อย่างเดียว (เบราว์เซอร์ปัจจุบันรองรับ ES2020 อยู่แล้ว) → top-level const ห้ามประกาศซ้ำข้ามไฟล์
-->
<script>
(function () {
  var FILES = <?= json_encode($jsxList) ?>;
  var CACHE_VER = 'r1';                       // เปลี่ยนเมื่อปรับ option ของ Babel เพื่อล้าง cache
  var BABEL_SRC = 'https://unpkg.com/@babel/standalone@7.29.0/babel.min.js';
  var BABEL_SRI = 'sha384-m08KidiNqLdpJqLq95G/LEi8Qvjl/xUYll3QILypMoQ65QorJ9Lvtp2RXYGBFj1y';

  function openDb() {
    return new Promise(function (res) {
      try {
        var r = indexedDB.open('vec_cgts_jsx', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('c'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function idbGet(db, k) {
    return new Promise(function (res) {
      if (!db) return res(null);
      try { var q = db.transaction('c').objectStore('c').get(k); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }
      catch (e) { res(null); }
    });
  }
  function idbPut(db, k, v) {
    if (!db) return;
    try { db.transaction('c', 'readwrite').objectStore('c').put(v, k); } catch (e) {}
  }
  var babelP = null;
  function loadBabel() {
    if (window.Babel) return Promise.resolve();
    if (!babelP) babelP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = BABEL_SRC; s.integrity = BABEL_SRI; s.crossOrigin = 'anonymous';
      s.onload = res; s.onerror = function () { rej(new Error('โหลด Babel ไม่สำเร็จ')); };
      document.head.appendChild(s);
    });
    return babelP;
  }
  function run(name, code) {
    var s = document.createElement('script');
    s.text = code + '\n//# sourceURL=' + name + '.jsx';
    document.body.appendChild(s);
  }
  function fail(msg) {
    var b = document.getElementById('app-boot');
    if (b) b.innerHTML = '<div style="color:#b42318;font-size:14px">' + msg + ' — กรุณารีเฟรชหน้าอีกครั้ง</div>';
  }

  openDb().then(function (db) {
    return Promise.all(FILES.map(function (f) { return idbGet(db, f.n); })).then(function (cached) {
      var tag = function (f) { return f.v + ':' + CACHE_VER; };
      var miss = FILES.filter(function (f, i) { return !cached[i] || cached[i].v !== tag(f); });
      if (miss.length) loadBabel();                                   // เริ่มโหลด Babel คู่ขนานกับไฟล์
      return Promise.all(FILES.map(function (f, i) {
        if (cached[i] && cached[i].v === tag(f)) return cached[i].code;
        return fetch(f.n + '.jsx?v=' + f.v).then(function (r) {
          if (!r.ok) throw new Error('โหลด ' + f.n + '.jsx ไม่สำเร็จ (' + r.status + ')');
          return r.text();
        }).then(function (src) {
          return loadBabel().then(function () {
            var code = Babel.transform(src, { presets: ['react'], filename: f.n + '.jsx' }).code;
            idbPut(db, f.n, { v: tag(f), code: code });
            return code;
          });
        });
      }));
    });
  }).then(function (codes) {
    codes.forEach(function (code, i) {
      try { run(FILES[i].n, code); } catch (e) { console.error(FILES[i].n + '.jsx', e); }
    });
  }).catch(function (e) { console.error(e); fail(e.message || 'โหลดระบบไม่สำเร็จ'); });
})();
</script>
</body>
</html>
