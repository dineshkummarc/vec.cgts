<?php
/* ============================================================
   api/audit_log.php — บันทึกการใช้งานระบบ (Audit log)
   เฉพาะ admin และ head_secretary

   GET                 → รายการ (แบ่งหน้า) ตามตัวกรอง
       ?from=YYYY-MM-DD&to=YYYY-MM-DD&user_id=&action=&q=&page=1&per_page=50
       action ลงท้ายด้วย * = ขึ้นต้นด้วย (เช่น ai_provider_*)
   GET ?meta=1         → รายชื่อผู้ใช้ + ประเภท action ที่มีในบันทึก (สำหรับตัวกรอง)
   GET ?export=csv     → ดาวน์โหลด CSV ตามตัวกรอง (สูงสุด 50,000 แถว)
   ============================================================ */
require_once __DIR__ . '/_common.php';

$auth = require_auth();
if (!in_array($auth['role'], ['admin', 'head_secretary'], true)) {
    err('ไม่มีสิทธิ์ดูบันทึกการใช้งาน', 403);
}
if ($_SERVER['REQUEST_METHOD'] !== 'GET') err('Method not allowed', 405);

$db = getDB();

// ── ตัวเลือกสำหรับตัวกรอง ─────────────────────────────────
if (!empty($_GET['meta'])) {
    $actions = $db->query("SELECT action, COUNT(*) AS n FROM audit_log GROUP BY action ORDER BY action")->fetchAll();
    $users = $db->query("
        SELECT u.id, u.display_name, u.username, u.role
        FROM users u
        WHERE u.id IN (SELECT DISTINCT user_id FROM audit_log WHERE user_id IS NOT NULL)
        ORDER BY u.display_name")->fetchAll();
    json_out(['actions' => $actions, 'users' => $users]);
}

// ── สร้างเงื่อนไขจากตัวกรอง ──────────────────────────────
$where = [];
$args  = [];
$isDate = fn($s) => is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s);

$from = $_GET['from'] ?? '';
$to   = $_GET['to'] ?? '';
if ($isDate($from)) { $where[] = 'a.created_at >= ?'; $args[] = $from . ' 00:00:00'; }
if ($isDate($to))   { $where[] = 'a.created_at < ?';  $args[] = date('Y-m-d', strtotime($to . ' +1 day')) . ' 00:00:00'; }

$uid = $_GET['user_id'] ?? '';
if ($uid === 'none') {
    $where[] = 'a.user_id IS NULL';
} elseif ($uid !== '' && ctype_digit((string)$uid)) {
    $where[] = 'a.user_id = ?'; $args[] = (int)$uid;
}

$act = trim((string)($_GET['action'] ?? ''));
if ($act !== '' && preg_match('/^[a-z0-9_]+\*?$/i', $act)) {
    if (str_ends_with($act, '*')) {
        $where[] = 'a.action LIKE ?';
        $args[]  = str_replace('_', '\\_', substr($act, 0, -1)) . '%';
    } else {
        $where[] = 'a.action = ?'; $args[] = $act;
    }
}

$q = trim((string)($_GET['q'] ?? ''));
if ($q !== '') {
    $like = '%' . addcslashes(mb_substr($q, 0, 100), '%_\\') . '%';
    $where[] = '(a.target_id LIKE ? OR a.detail LIKE ? OR a.ip LIKE ? OR u.display_name LIKE ? OR u.username LIKE ?)';
    array_push($args, $like, $like, $like, $like, $like);
}

$whereSql = $where ? 'WHERE ' . implode(' AND ', $where) : '';
$baseSql  = "FROM audit_log a LEFT JOIN users u ON u.id = a.user_id $whereSql";
$cols     = "a.id, a.created_at, a.user_id, u.display_name, u.username, u.role, a.action, a.target_id, a.detail, a.ip";
$filterDesc = mb_substr(urldecode(http_build_query(array_filter([
    'from' => $from, 'to' => $to, 'user_id' => $uid, 'action' => $act, 'q' => $q,
], fn($v) => $v !== '' && $v !== null))), 0, 250);

// ── ส่งออก CSV ───────────────────────────────────────────
if (($_GET['export'] ?? '') === 'csv') {
    $st = $db->prepare("SELECT $cols $baseSql ORDER BY a.id DESC LIMIT 50000");
    $st->execute($args);
    audit('audit_log_export', null, $filterDesc ?: 'ทั้งหมด');

    ob_end_clean();
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="audit_log_' . date('Ymd_His') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // BOM ให้ Excel อ่านภาษาไทยได้
    fputcsv($out, ['ลำดับ', 'วันเวลา', 'ชื่อผู้ใช้', 'ชื่อ-สกุล', 'บทบาท', 'การดำเนินการ', 'เป้าหมาย', 'รายละเอียด', 'IP']);
    // กันสูตร Excel (CSV injection)
    $safe = fn($v) => (is_string($v) && $v !== '' && strpbrk($v[0], '=+-@') !== false) ? "'" . $v : $v;
    while ($r = $st->fetch()) {
        fputcsv($out, array_map($safe, [
            $r['id'], $r['created_at'], $r['username'], $r['display_name'], $r['role'],
            $r['action'], $r['target_id'], $r['detail'], $r['ip'],
        ]));
    }
    fclose($out);
    exit;
}

// ── รายการแบ่งหน้า ───────────────────────────────────────
$perPage = max(10, min(200, (int)($_GET['per_page'] ?? 50)));
$page    = max(1, (int)($_GET['page'] ?? 1));

$cnt = $db->prepare("SELECT COUNT(*) $baseSql");
$cnt->execute($args);
$total = (int)$cnt->fetchColumn();
$pages = max(1, (int)ceil($total / $perPage));
$page  = min($page, $pages);

$st = $db->prepare("SELECT $cols $baseSql ORDER BY a.id DESC LIMIT " . (int)$perPage . " OFFSET " . (int)(($page - 1) * $perPage));
$st->execute($args);
$rows = $st->fetchAll();

// เป้าหมายที่เป็นเลขสำนวน → ให้หน้าเว็บกดเปิดสำนวนได้
$targets = array_values(array_unique(array_filter(array_column($rows, 'target_id'), fn($t) => $t !== null && $t !== '')));
$caseIds = [];
if ($targets) {
    $in = implode(',', array_fill(0, count($targets), '?'));
    $cs = $db->prepare("SELECT id FROM cases WHERE id IN ($in)");
    $cs->execute($targets);
    $caseIds = array_flip($cs->fetchAll(PDO::FETCH_COLUMN));
}
foreach ($rows as &$r) {
    $r['id']        = (int)$r['id'];
    $r['user_id']   = $r['user_id'] !== null ? (int)$r['user_id'] : null;
    $r['is_case']   = $r['target_id'] !== null && isset($caseIds[$r['target_id']]);
}
unset($r);

// บันทึกการเปิดดูเฉพาะหน้าแรกเพื่อไม่ให้บันทึกท่วมเมื่อเปลี่ยนหน้า
if ($page === 1) audit('audit_log_view', null, $filterDesc ?: 'ทั้งหมด');

json_out([
    'rows'     => $rows,
    'total'    => $total,
    'page'     => $page,
    'pages'    => $pages,
    'per_page' => $perPage,
]);
