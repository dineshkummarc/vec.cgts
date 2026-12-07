<?php
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_purezip.php';
$actor  = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$db     = getDB();
$id     = isset($_GET['id']) ? (int)$_GET['id'] : 0;

$VALID_CATS = ['group_name', 'job_title', 'channel_type', 'channel_item', 'order_template', 'external_agency', 'external_agency_sub'];

function isLookupAdmin($actor): bool {
    return $actor['role'] === 'admin' || !empty($actor['can_manage_users']);
}
/** ผู้จัดการรายชื่อประเภทหน่วยงาน/หน่วยงานที่ส่งsubject (หมวด channel_*) ได้ทุกรายการ: admin + หัวหน้าธุรการ */
function isChannelManager($actor): bool {
    return isLookupAdmin($actor) || ($actor['role'] ?? '') === 'head_secretary';
}
function needAdmin($actor) {
    if (!isLookupAdmin($actor)) err('ไม่มีสิทธิ์จัดการรายการอ้างอิง', 403);
}

// หมวดที่ผู้ใช้ทั่วไปเพิ่มเองได้ และแก้/ลบได้เฉพาะรายการที่ตัวเองสร้าง
$USER_CATS = ['channel_type', 'channel_item'];
// หน่วยงานต้นสังกัดภายนอก (+ หน่วยงานย่อย) — หัวหน้าธุรการจัดการได้ทั้งหมด
$HS_CATS = ['external_agency', 'external_agency_sub'];

// lookup_items.created_by อาจยังไม่ได้ migrate
$HAS_CREATOR = in_array('created_by', $db->query("SHOW COLUMNS FROM lookup_items")->fetchAll(PDO::FETCH_COLUMN), true);

/** แถวเป้าหมาย + ตรวจสิทธิ์: admin ทุกหมวด / ผู้สร้าง เฉพาะหมวด channel_* */
function lookupRowForEdit(PDO $db, int $id, array $actor, array $userCats, bool $hasCreator): array {
    $st = $db->prepare('SELECT * FROM lookup_items WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) err('ไม่พบรายการ', 404);
    if (isLookupAdmin($actor)) return $row;
    if (isChannelManager($actor) && in_array($row['category'], $userCats, true)) return $row;
    if (isChannelManager($actor) && in_array($row['category'], ['external_agency', 'external_agency_sub'], true)) return $row;
    $own = $hasCreator && (int)($row['created_by'] ?? 0) === (int)$actor['id'];
    if (!$own || !in_array($row['category'], $userCats, true))
        err('แก้ไขได้เฉพาะผู้ดูแลระบบ หัวหน้าธุรการ หรือผู้ที่เพิ่มรายการนี้', 403);
    return $row;
}

/** เติม can_edit ให้แต่ละแถว */
function withCanEdit(array $rows, array $actor, string $cat, array $userCats): array {
    $admin = isLookupAdmin($actor) || (isChannelManager($actor) && in_array($cat, array_merge($userCats, ['external_agency', 'external_agency_sub']), true));
    foreach ($rows as &$r) {
        $r['can_edit'] = $admin || (in_array($cat, $userCats, true) && (int)($r['created_by'] ?? 0) === (int)$actor['id']);
    }
    return $rows;
}

/* ── GET ?action=export — ส่งออก ZIP ────────────────────── */
if ($method === 'GET' && ($_GET['action'] ?? '') === 'export') {
    needAdmin($actor);

    $rows = $db->query(
        "SELECT id, category, name, sort_order, active
         FROM lookup_items
         ORDER BY category, sort_order, name"
    )->fetchAll(PDO::FETCH_ASSOC);

    $bycat = [];
    foreach ($rows as $r) {
        $bycat[$r['category']][] = [
            'id'         => (int)$r['id'],
            'name'       => $r['name'],
            'sort_order' => (int)$r['sort_order'],
            'active'     => (int)$r['active'],
        ];
    }

    $zip = new PureZip();
    $zip->addFromString('lookups.json',
        json_encode([
            'exported_at' => date('c'),
            'categories'  => $bycat,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));

    $bytes = $zip->bytes();
    audit('lookup_export', 'all', count($rows) . ' items');

    $filename = 'lookups_' . date('Ymd_His') . '.zip';
    ob_end_clean();
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Content-Length: ' . strlen($bytes));
    header('Cache-Control: no-store');
    echo $bytes;
    exit;
}

/* ── GET ?cat= — รายการในหมวดนั้น ───────────────────────── */
if ($method === 'GET') {
    global $VALID_CATS;
    $cat    = trim($_GET['cat'] ?? '');
    $subCat = trim($_GET['sub_cat'] ?? '');
    if (!in_array($cat, $VALID_CATS)) err('category ไม่ถูกต้อง', 400);

    // ชื่อกลุ่มงาน: ใช้ตาราง groups (หน้า "จัดการกลุ่ม") เป็นแหล่งเดียว ให้ทุกฟอร์มตรงกัน
    if ($cat === 'group_name') {
        try {
            $rows = $db->query("SELECT id, name, NULL AS sub_category, 0 AS sort_order FROM `groups` ORDER BY name")->fetchAll();
            if ($rows) json_out($rows);
        } catch (Throwable) {}
        $stmt = $db->prepare("SELECT MIN(id) AS id, name, NULL AS sub_category, MIN(sort_order) AS sort_order FROM lookup_items
                               WHERE category='group_name' AND active=1 GROUP BY name ORDER BY MIN(sort_order), name");
        $stmt->execute();
        json_out($stmt->fetchAll());
    }

    $creatorSel = $HAS_CREATOR ? ', l.created_by, u.display_name AS created_by_name' : ', NULL AS created_by, NULL AS created_by_name';
    $creatorJoin = $HAS_CREATOR ? ' LEFT JOIN users u ON u.id = l.created_by' : '';
    if ($subCat !== '') {
        $stmt = $db->prepare(
            "SELECT l.id, l.name, l.sub_category, l.sort_order $creatorSel FROM lookup_items l $creatorJoin
             WHERE l.category=? AND l.sub_category=? AND l.active=1
             ORDER BY l.sort_order, l.name"
        );
        $stmt->execute([$cat, $subCat]);
    } else {
        $stmt = $db->prepare(
            "SELECT l.id, l.name, l.sub_category, l.sort_order $creatorSel FROM lookup_items l $creatorJoin
             WHERE l.category=? AND l.active=1
             ORDER BY l.sort_order, l.name"
        );
        $stmt->execute([$cat]);
    }
    json_out(withCanEdit($stmt->fetchAll(), $actor, $cat, $USER_CATS));
}

/* ── POST ?action=import — นำเข้าจาก ZIP ────────────────── */
if ($method === 'POST' && ($_GET['action'] ?? '') === 'import') {
    needAdmin($actor);

    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK)
        err('กรุณาเลือกไฟล์ ZIP ที่ต้องการนำเข้า');

    $file = $_FILES['file'];
    if ($file['size'] > 5 * 1024 * 1024) err('ไฟล์ ZIP ขนาดใหญ่เกิน 5 MB');

    $fh    = fopen($file['tmp_name'], 'rb');
    $magic = fread($fh, 4);
    fclose($fh);
    if ($magic !== "PK\x03\x04") err('ไฟล์ที่อัปโหลดไม่ใช่ ZIP');

    $zipData = file_get_contents($file['tmp_name']);
    $json    = PureZip::getFromName($zipData, 'lookups.json');
    if ($json === false) err('ไม่พบ lookups.json — กรุณาใช้ไฟล์ที่ส่งออกจากระบบนี้เท่านั้น');

    $data = json_decode($json, true);
    if (!isset($data['categories']) || !is_array($data['categories']))
        err('lookups.json ไม่ถูกต้อง');

    global $VALID_CATS;
    // ไม่มี unique key ในตาราง → ตรวจเองก่อน (เดิมใช้ ON DUPLICATE KEY ทำให้นำเข้าซ้ำทุกครั้ง)
    $find = $db->prepare("SELECT id FROM lookup_items WHERE category=? AND name=? AND (sub_category IS NULL OR sub_category='') ORDER BY id LIMIT 1");
    $upd  = $db->prepare("UPDATE lookup_items SET sort_order=?, active=? WHERE id=?");
    $stmt = $db->prepare("INSERT INTO lookup_items (category, name, sort_order, active) VALUES (?,?,?,?)");

    $imported = 0; $skipped = 0; $errors = [];

    foreach ($data['categories'] as $cat => $items) {
        if (!in_array($cat, $VALID_CATS)) { $errors[] = "category '{$cat}' ไม่รองรับ — ข้าม"; continue; }
        if (!is_array($items)) continue;
        foreach ($items as $idx => $item) {
            $name = trim($item['name'] ?? '');
            if (!$name) { $skipped++; continue; }
            if ($cat === 'group_name') { $skipped++; continue; } // ชื่อกลุ่มงานจัดการที่ "จัดการกลุ่ม"
            try {
                $sort   = (int)($item['sort_order'] ?? 0);
                $active = isset($item['active']) ? (int)$item['active'] : 1;
                $find->execute([$cat, $name]);
                $exId = $find->fetchColumn();
                if ($exId) $upd->execute([$sort, $active, $exId]);
                else       $stmt->execute([$cat, $name, $sort, $active]);
                $imported++;
            } catch (PDOException $e) {
                $errors[] = "{$cat}/{$name}: " . $e->getMessage();
            }
        }
    }

    audit('lookup_import', 'all', "นำเข้า {$imported} รายการ");
    json_out(['ok' => true, 'imported' => $imported, 'skipped' => $skipped, 'errors' => $errors]);
}

/* ── POST — เพิ่มรายการ ──────────────────────────────────── */
if ($method === 'POST') {
    global $VALID_CATS, $HS_CATS;
    $body    = json_decode(file_get_contents('php://input'), true) ?? [];
    $cat     = trim($body['category']     ?? '');
    $name    = trim($body['name']         ?? '');
    $subCat  = trim($body['sub_category'] ?? '');

    if (!in_array($cat, $VALID_CATS)) err('category ไม่ถูกต้อง', 400);
    if (!$name) err('name จำเป็น', 400);

    // channel_type / channel_item: ผู้ใช้ทุกคนที่ login แล้วเพิ่มได้
    // หมวดอื่น: เฉพาะ admin / user manager
    $selfService = in_array($cat, ['channel_type', 'channel_item']);
    if (!$selfService && !(in_array($cat, $HS_CATS, true) && isChannelManager($actor))) needAdmin($actor);

    /* ตรวจซ้ำในหมวดเดียวกัน (+ sub_category ถ้ามี) */
    if ($subCat !== '') {
        $dup = $db->prepare("SELECT id FROM lookup_items WHERE category=? AND sub_category=? AND name=? AND active=1");
        $dup->execute([$cat, $subCat, $name]);
    } else {
        $dup = $db->prepare("SELECT id FROM lookup_items WHERE category=? AND name=? AND active=1 AND (sub_category IS NULL OR sub_category='')");
        $dup->execute([$cat, $name]);
    }
    if ($dup->fetch()) {
        /* ส่ง id กลับแทน error เพื่อให้ frontend ใช้ id นั้นได้ทันที */
        $ex = $db->prepare("SELECT id, name, sub_category, sort_order FROM lookup_items WHERE category=? AND name=? AND active=1" . ($subCat !== '' ? " AND sub_category=?" : " AND (sub_category IS NULL OR sub_category='')"));
        $ex->execute($subCat !== '' ? [$cat, $name, $subCat] : [$cat, $name]);
        json_out($ex->fetch());
    }

    if ($HAS_CREATOR) {
        $db->prepare("INSERT INTO lookup_items (category, sub_category, name, created_by) VALUES (?,?,?,?)")
           ->execute([$cat, $subCat !== '' ? $subCat : null, $name, (int)$actor['id']]);
    } elseif ($subCat !== '') {
        $db->prepare("INSERT INTO lookup_items (category, sub_category, name) VALUES (?,?,?)")->execute([$cat, $subCat, $name]);
    } else {
        $db->prepare("INSERT INTO lookup_items (category, name) VALUES (?,?)")->execute([$cat, $name]);
    }
    $nid = (int)$db->lastInsertId();
    audit('lookup_create', $nid, "$cat: $name");

    $stmt = $db->prepare("SELECT id, name, sub_category, sort_order FROM lookup_items WHERE id=?");
    $stmt->execute([$nid]);
    json_out($stmt->fetch());
}

/* ── PATCH ?id= — แก้ไขชื่อ ─────────────────────────────── */
if ($method === 'PATCH' && $id) {
    $row  = lookupRowForEdit($db, $id, $actor, $USER_CATS, $HAS_CREATOR);
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $name = trim($body['name'] ?? '');
    if (!$name) err('name จำเป็น', 400);
    if (mb_strlen($name) > 200) err('ชื่อยาวเกิน 200 ตัวอักษร');

    $dup = $db->prepare("SELECT id FROM lookup_items WHERE category=? AND name=? AND active=1 AND id<>? AND COALESCE(sub_category,'')=COALESCE(?, '')");
    $dup->execute([$row['category'], $name, $id, $row['sub_category']]);
    if ($dup->fetch()) err('มีชื่อนี้อยู่แล้ว');

    $db->prepare("UPDATE lookup_items SET name=? WHERE id=?")->execute([$name, $id]);
    // เปลี่ยนชื่อประเภทหน่วยงาน → หน่วยงานในประเภทนั้นย้ายตามชื่อใหม่
    if ($row['category'] === 'channel_type' && $row['name'] !== $name) {
        $db->prepare("UPDATE lookup_items SET sub_category=? WHERE category='channel_item' AND sub_category=?")->execute([$name, $row['name']]);
    }
    if ($row['category'] === 'external_agency' && $row['name'] !== $name) {
        $db->prepare("UPDATE lookup_items SET sub_category=? WHERE category='external_agency_sub' AND sub_category=?")->execute([$name, $row['name']]);
    }
    audit('lookup_update', $id, "{$row['category']}: {$row['name']} → {$name}");

    $stmt = $db->prepare("SELECT id, name, sort_order FROM lookup_items WHERE id=?");
    $stmt->execute([$id]);
    json_out($stmt->fetch());
}

/* ── DELETE ?id= — ปิดใช้งาน (soft delete) ─────────────── */
if ($method === 'DELETE' && $id) {
    $row = lookupRowForEdit($db, $id, $actor, $USER_CATS, $HAS_CREATOR);
    $db->prepare("UPDATE lookup_items SET active=0 WHERE id=?")->execute([$id]);
    audit('lookup_delete', $id, "{$row['category']}: {$row['name']}");
    json_out(['ok' => true]);
}

err('Method not allowed', 405);
