<?php
require_once __DIR__ . '/_common.php';

$method = $_SERVER['REQUEST_METHOD'];
$id     = trim($_GET['id'] ?? '');

/* ====== helpers ====== */

/**
 * สร้าง/ลบ calendar_event ประเภท sla_deadline สำหรับสำนวนที่ระบุ
 * เรียกหลังจาก UPDATE cases (assignee หรือ status เปลี่ยน)
 */
function syncSlaCalEvent(PDO $db, string $caseId, int $createdBy): void {
    // ตรวจสอบ / เพิ่ม sla_deadline เข้า ENUM ถ้ายังไม่มี
    $colInfo = $db->query("SHOW COLUMNS FROM calendar_events WHERE Field='event_type'")->fetch();
    $enumHasSla = $colInfo && strpos($colInfo['Type'], 'sla_deadline') !== false;
    if (!$enumHasSla) {
        try {
            $db->exec("ALTER TABLE calendar_events MODIFY event_type
                ENUM('meeting','court','investigation','document','committee','sla_deadline') NOT NULL");
        } catch (Throwable) { return; } // ยัง migrate ไม่ได้ — skip
    }
    // ลบ event เก่าเสมอก่อน
    $db->prepare("DELETE FROM calendar_events WHERE event_type='sla_deadline' AND case_id=?")
       ->execute([$caseId]);

    // ดึงข้อมูลสำนวนล่าสุด
    $row = $db->prepare("
        SELECT c.subject, c.track, c.cat, c.received_date,
               c.assignee_id, c.status
        FROM cases c WHERE c.id = ?
    ");
    $row->execute([$caseId]);
    $c = $row->fetch();

    if (!$c || !$c['assignee_id'] || !$c['received_date'] || $c['status'] === 'closed') return;

    // หาจำนวนวัน SLA จาก sla_settings
    $ss = $db->prepare("SELECT days FROM sla_settings WHERE track=? AND cat=? LIMIT 1");
    $ss->execute([$c['track'], $c['cat']]);
    $days = $ss->fetchColumn();
    if (!$days) return;

    $deadline = date('Y-m-d', strtotime($c['received_date'] . " +{$days} days"));
    $title    = 'ครบ SLA: ' . mb_substr($c['subject'], 0, 80);

    $db->prepare("
        INSERT INTO calendar_events (event_type, title, event_date, case_id, officer_id, created_by)
        VALUES ('sla_deadline', ?, ?, ?, ?, ?)
    ")->execute([$title, $deadline, $caseId, $c['assignee_id'], $createdBy]);
}

function buildCase(array $row, PDO $db): array {
    // files
    // ฉบับลงนาม (ฟีเจอร์ทดลอง) — kind/parent_file_id อาจยังไม่ได้ migrate
    static $signCols = null, $vcCol = false;
    if ($signCols === null) {
        $fcols = $db->query("SHOW COLUMNS FROM case_files")->fetchAll(PDO::FETCH_COLUMN);
        $signCols = in_array('kind', $fcols, true);
        $vcCol = in_array('verify_code', $fcols, true);
    }
    $fs = $db->prepare($signCols
        ? "SELECT f.id, f.filename AS n, f.stored_name AS sn, f.size_label AS s, f.cls AS c, f.created_at AS at,
                  f.kind, f.parent_file_id AS parent, f.source_file_id AS src, f.signed_at, f.sign_note, f.sha256, f.stamp_meta,
                  " . ($vcCol ? 'f.verify_code' : 'NULL AS verify_code') . ", u.display_name AS signed_by_name
             FROM case_files f LEFT JOIN users u ON u.id = f.signed_by WHERE f.case_id = ? ORDER BY f.id"
        : 'SELECT id, filename AS n, stored_name AS sn, size_label AS s, cls AS c FROM case_files WHERE case_id = ? ORDER BY id');
    $fs->execute([$row['id']]);
    $row['files'] = $fs->fetchAll();

    // เวียนหนังสือแล้วหรือยัง (circulars.case_id อาจยังไม่ได้ migrate)
    try {
        $ci = $db->prepare('SELECT id FROM circulars WHERE case_id = ? ORDER BY id LIMIT 1');
        $ci->execute([$row['id']]);
        $row['circular_id'] = ($v = $ci->fetchColumn()) ? (int)$v : null;
    } catch (Throwable) { $row['circular_id'] = null; }

    // กลุ่มที่ผู้บริหารมอบหมาย — ใช้ assigned_group ถ้ามี
    // ถ้ายังว่าง (เรื่องเก่า / ยังไม่ได้ migrate) → ดึงจาก proposal ที่อนุมัติล่าสุด
    $assignedGroup = $row['assigned_group'] ?? null;
    if (!$assignedGroup) {
        try {
            $pcols = $db->query("SHOW COLUMNS FROM case_task_proposals")->fetchAll(PDO::FETCH_COLUMN);
            $hasFinalGroup = in_array('final_group', $pcols);
            $hasPropGroups = in_array('proposed_groups', $pcols);
            $sel = ['1 AS _x'];
            if ($hasFinalGroup) $sel[] = 'final_group';
            if ($hasPropGroups) $sel[] = 'proposed_groups';
            $pq = $db->prepare("SELECT " . implode(',', $sel) . "
                FROM case_task_proposals
                WHERE case_id=? AND from_task_no=0 AND status IN ('approved','changed')
                ORDER BY reviewed_at DESC, id DESC LIMIT 1");
            $pq->execute([$row['id']]);
            $p = $pq->fetch();
            if ($p) {
                if (!empty($p['final_group'])) {
                    $assignedGroup = $p['final_group'];
                } elseif (!empty($p['proposed_groups'])) {
                    $g = json_decode($p['proposed_groups'], true);
                    if (is_array($g) && count($g)) $assignedGroup = $g[0];
                }
            }
        } catch (Throwable $e) { /* graceful */ }
    }
    $row['assigned_group'] = $assignedGroup;
    $row['co_groups'] = cgtsCoGroups($row['co_groups'] ?? null);

    // สายงานของเรื่อง (legal = นิติการปกติ / general = กลุ่มบริหารทั่วไป — หัวหน้ากลุ่มเป็นหัวหน้าธุรการ)
    $workTrack = caseWorkTrack($db, $assignedGroup);
    $row['work_track'] = $workTrack;

    // sla_steps เฉพาะสายของเรื่อง (common + track ของเรื่อง); ถ้ายังไม่มีคอลัมน์ track → ทั้งหมด
    try {
        $slaCols = $db->query("SHOW COLUMNS FROM sla_steps")->fetchAll(PDO::FETCH_COLUMN);
        if (in_array('track', $slaCols)) {
            $st = $db->prepare("SELECT * FROM sla_steps WHERE active = 1 AND track IN ('common', ?) ORDER BY sort_order");
            $st->execute([$workTrack]);
            $allSteps = $st->fetchAll();
        } else {
            $allSteps = $db->query("SELECT * FROM sla_steps WHERE active = 1 ORDER BY sort_order")->fetchAll();
        }
    } catch (Throwable $e) {
        $allSteps = $db->query("SELECT * FROM sla_steps WHERE active = 1 ORDER BY sort_order")->fetchAll();
    }
    // SLA เฉพาะเรื่อง (ถ้าปรับไว้) ทับค่าเริ่มต้นของระบบ
    $slaOverride = case_sla_overrides($db, $row['id']);
    $row['sla_override'] = $slaOverride ?: null;
    foreach ($allSteps as &$s) {
        $s['days_default'] = (int)$s['days_allowed'];
        if (isset($slaOverride[$s['step_key']])) $s['days_allowed'] = $slaOverride[$s['step_key']];
    }
    unset($s);
    $stepsMap = [];
    foreach ($allSteps as $s) $stepsMap[$s['step_key']] = $s;

    // events ของสำนวนนี้ (order_items อาจยังไม่ได้ migrate)
    $evCols = $db->query("SHOW COLUMNS FROM case_events")->fetchAll(PDO::FETCH_COLUMN);
    $orderSel = in_array('order_items', $evCols) ? 'order_items' : 'NULL AS order_items';
    $ev = $db->prepare("
        SELECT id, title AS t, actor AS who, moment AS m, detail AS d,
               ev_status AS st, icon AS ic, step_key, started_at, completed_at,
               attachment_name, attachment_path, attachment_size, $orderSel
        FROM case_events WHERE case_id = ? ORDER BY sort_order
    ");
    $ev->execute([$row['id']]);
    $today = new DateTime(date('Y-m-d'));

    // map event by step_key
    $evByStep = [];
    $freeEvents = [];
    foreach ($ev->fetchAll() as $e) {
        if ($e['step_key'] && isset($stepsMap[$e['step_key']])) {
            $evByStep[$e['step_key']] = $e;
        } else {
            $freeEvents[] = $e;
        }
    }

    // auto-close: ขั้นที่ค้าง active/pending แต่มีขั้นถัดไป (sort_order สูงกว่า) เริ่มไปแล้ว
    // → ถือว่าเสร็จโดยปริยาย (ข้อมูลเก่าก่อนระบบอัตโนมัติ) ปิดให้และบันทึกลง DB
    $maxStartedOrder = 0;
    $startedAtByOrder = []; // sort_order => started_at ของขั้นที่เริ่มแล้ว
    foreach ($evByStep as $k => $e) {
        if (!empty($e['started_at'])) {
            $ord = (int)$stepsMap[$k]['sort_order'];
            $startedAtByOrder[$ord] = $e['started_at'];
            if ($ord > $maxStartedOrder) $maxStartedOrder = $ord;
        }
    }
    if ($maxStartedOrder > 0) {
        ksort($startedAtByOrder);
        foreach ($evByStep as $k => $e) {
            $ord = (int)$stepsMap[$k]['sort_order'];
            if ($ord < $maxStartedOrder && $e['st'] !== 'done' && !empty($e['started_at'])) {
                // ใช้เวลาเริ่มของขั้นถัดไปที่ใกล้ที่สุดเป็นเวลาเสร็จ
                $doneAt = null;
                foreach ($startedAtByOrder as $o => $t) { if ($o > $ord) { $doneAt = $t; break; } }
                $db->prepare("UPDATE case_events SET ev_status='done', completed_at = COALESCE(completed_at, ?) WHERE id = ?")
                   ->execute([$doneAt ?: $e['started_at'], (int)$e['id']]);
                $evByStep[$k]['st'] = 'done';
                $evByStep[$k]['completed_at'] = $e['completed_at'] ?: ($doneAt ?: $e['started_at']);
            }
        }
    }

    // สร้าง steps array (backbone + merge event)
    $steps = [];
    foreach ($allSteps as $s) {
        $allowed = (int)$s['days_allowed'];
        $e       = $evByStep[$s['step_key']] ?? null;
        $start   = ($e && $e['started_at'])   ? new DateTime($e['started_at'])   : null;
        $done    = ($e && $e['completed_at']) ? new DateTime($e['completed_at']) : null;
        $used    = $start ? (int)$start->diff($done ?? $today)->days : null;
        $remain  = $used !== null ? $allowed - $used : null;
        $sla     = null;
        if ($remain !== null) {
            if ($remain < 0)                                   $sla = 'r';
            elseif ($remain <= max(1,(int)($allowed * 0.25))) $sla = 'a';
            else                                               $sla = 'g';
        }
        $steps[] = [
            'step_key'     => $s['step_key'],
            'label'        => $s['label'],
            'days_allowed' => $allowed,
            'days_default' => (int)$s['days_default'],
            'days_custom'  => $allowed !== (int)$s['days_default'],
            'sort_order'   => (int)$s['sort_order'],
            // event data (null ถ้าไม่มี event link)
            'event_id'     => $e ? (int)$e['id']  : null,
            'ev_status'    => $e ? $e['st']        : 'pending',
            'started_at'   => $e ? $e['started_at']   : null,
            'completed_at' => $e ? $e['completed_at'] : null,
            'actor'           => $e ? $e['who']             : null,
            'detail'          => $e ? $e['d']               : null,
            'moment'          => $e ? $e['m']               : null,
            'attachment_name' => $e ? $e['attachment_name'] : null,
            'attachment_path' => $e ? $e['attachment_path'] : null,
            'attachment_size' => $e ? $e['attachment_size'] : null,
            'order_items'     => ($e && !empty($e['order_items'])) ? json_decode($e['order_items'], true) : null,
            // computed
            'days_used'    => $used,
            'days_remain'  => $remain,
            'step_sla'     => $sla,
        ];
    }
    $row['steps'] = $steps;

    // ชื่อผู้ดำรงตำแหน่งของเรื่องนี้ — แสดงต่อท้ายชื่อขั้นตอนในไทม์ไลน์ (เช่น "เสนอ ผอ.กลุ่ม · นายวรวุฒิ")
    $row['position_people'] = (function () use ($db, $row) {
        $pp = [];
        $one = function (string $sql, array $p = []) use ($db) {
            try { $s = $db->prepare($sql); $s->execute($p); return $s->fetchColumn() ?: null; } catch (Throwable) { return null; }
        };
        $prop = null;
        try {
            $s = $db->prepare("SELECT u.display_name AS p_name, r.display_name AS r_name
                               FROM case_task_proposals p LEFT JOIN users u ON u.id = p.proposed_by LEFT JOIN users r ON r.id = p.reviewed_by
                               WHERE p.case_id = ? AND p.from_task_no = 0 ORDER BY (p.status IN ('approved','changed')) DESC, p.id DESC LIMIT 1");
            $s->execute([$row['id']]); $prop = $s->fetch() ?: null;
        } catch (Throwable) {}
        $pp['dir_admin'] = ($prop['r_name'] ?? null)
            ?: $one("SELECT display_name FROM users WHERE role = 'dir_admin' AND active = 1 ORDER BY id LIMIT 1");
        $pp['head_secretary'] = ($prop['p_name'] ?? null)
            ?: $one("SELECT display_name FROM users WHERE role = 'head_secretary' AND active = 1 ORDER BY id LIMIT 1");
        if (!empty($row['assigned_group'])) {
            $pp['group_leader'] = $one("SELECT u.display_name FROM `groups` g JOIN users u ON u.id = g.leader_id WHERE g.name = ? LIMIT 1", [$row['assigned_group']]);
        }
        if (!empty($row['lawyer_id']))   $pp['lawyer'] = $one("SELECT name FROM officers WHERE id = ?", [$row['lawyer_id']]);
        if (!empty($row['assignee_id'])) $pp['clerk']  = $one("SELECT name FROM officers WHERE id = ?", [$row['assignee_id']]);
        return array_filter($pp);
    })();

    // events ทั่วไป (ไม่มี step_key) + events ที่มี step_key (backward-compat)
    $events = [];
    foreach ($freeEvents as $e) $events[] = $e;
    foreach ($evByStep as $e) {
        $step    = $stepsMap[$e['step_key']];
        $allowed = (int)$step['days_allowed'];
        $start   = $e['started_at']   ? new DateTime($e['started_at'])   : null;
        $done    = $e['completed_at'] ? new DateTime($e['completed_at']) : null;
        $used    = $start ? (int)$start->diff($done ?? $today)->days : null;
        $remain  = $used !== null ? $allowed - $used : null;
        $sla2    = null;
        if ($remain !== null) {
            if ($remain < 0)                                   $sla2 = 'r';
            elseif ($remain <= max(1,(int)($allowed * 0.25))) $sla2 = 'a';
            else                                               $sla2 = 'g';
        }
        $e['step_label'] = $step['label']; $e['step_days_allowed'] = $allowed;
        $e['step_days_used'] = $used; $e['step_days_remain'] = $remain; $e['step_sla'] = $sla2;
        $events[] = $e;
    }
    $row['events'] = $events;

    // normalize field names ให้ตรงกับ list query
    $row['assignee'] = $row['assignee_id'] ?? null;

    // นิติกรผู้ดำเนินการ (ถ้ามี)
    $row['lawyer'] = $row['lawyer_id'] ?? null;
    if (!empty($row['lawyer_id'])) {
        try {
            $lw = $db->prepare('SELECT name, init, job_title, group_name FROM officers WHERE id = ?');
            $lw->execute([$row['lawyer_id']]);
            $lwRow = $lw->fetch();
            if ($lwRow) {
                $row['lawyer_name']  = $lwRow['name'];
                $row['lawyer_init']  = $lwRow['init'];
                $row['lawyer_role']  = $lwRow['job_title'];
                $row['lawyer_group'] = $lwRow['group_name'];
            }
        } catch (Throwable $e) { /* graceful */ }
    }

    // ข้อสั่งการล่าสุดจากการอนุมัติข้อเสนอ (review_note) — ใช้ pre-fill ตอนยืนยันมอบหมาย
    try {
        $rn = $db->prepare("SELECT review_note FROM case_task_proposals
            WHERE case_id=? AND from_task_no=0 AND review_note IS NOT NULL AND review_note<>''
            ORDER BY reviewed_at DESC, id DESC LIMIT 1");
        $rn->execute([$row['id']]);
        $row['review_note'] = $rn->fetchColumn() ?: null;
    } catch (Throwable $e) { $row['review_note'] = null; }

    // มีการรายงานผลจากนิติกรแล้วหรือยัง (ใช้แสดงปุ่มเกษียนรายงานถึง ผอ.สำนัก)
    try {
        $hr = $db->prepare("SELECT 1 FROM case_events WHERE case_id=? AND title IN ('รายงานผลการดำเนินการ','รายงานการดำเนินงาน') LIMIT 1");
        $hr->execute([$row['id']]);
        // ถูกส่งกลับให้แก้ไข (report_sent_at = NULL) → ถือว่ายังไม่มีรายงานจนกว่านิติกรจะส่งใหม่
        $row['has_report'] = (bool)$hr->fetchColumn()
            && (!array_key_exists('report_sent_at', $row) || !empty($row['report_sent_at']) || ($row['work_track'] ?? '') === 'general');
    } catch (Throwable $e) { $row['has_report'] = false; }

    // ผอ.สำนักส่งกลับให้ ผอ.กลุ่มแก้ไข (ยังไม่ได้เสนอรายงานใหม่) — แสดงให้ ผอ.กลุ่มเห็น
    $row['boss_return_note'] = null;
    try {
        $br = $db->prepare("SELECT id, actor, detail, moment FROM case_events WHERE case_id=? AND title='ผอ.สำนักส่งกลับให้ ผอ.กลุ่มแก้ไข' ORDER BY id DESC LIMIT 1");
        $br->execute([$row['id']]);
        if ($b = $br->fetch()) {
            $fw = $db->prepare("SELECT 1 FROM case_events WHERE case_id=? AND id>? AND title IN ('ผอ.กลุ่มส่งรายงานให้ธุรการ','ผอ.กลุ่มเสนอรายงานถึง ผอ.สำนัก','หัวหน้าธุรการเสนอรายงานถึง ผอ.สำนัก') LIMIT 1");
            $fw->execute([$row['id'], (int)$b['id']]);
            if (!$fw->fetchColumn()) $row['boss_return_note'] = ['text' => $b['detail'], 'by' => $b['actor'], 'at' => $b['moment']];
        }
    } catch (Throwable $e) {}

    // ส่งรายงานให้หน่วยงานภายนอก — ข้อสั่งการ ผอ.สำนักล่าสุด
    $row['ext_note'] = null;
    if (!empty($row['ext_sent_at'])) {
        try {
            $xn = $db->prepare("SELECT detail, actor, moment FROM case_events WHERE case_id=? AND title='ผอ.สำนักสั่งส่งรายงานให้หน่วยงานภายนอก' ORDER BY id DESC LIMIT 1");
            $xn->execute([$row['id']]);
            if ($x = $xn->fetch()) $row['ext_note'] = ['text' => $x['detail'], 'by' => $x['actor'], 'at' => $x['moment']];
        } catch (Throwable) {}
    }

    // ข้อสั่งการให้แก้ไขรายงานล่าสุด (ยังไม่ได้ส่งรายงานใหม่) — แสดงให้นิติกรเห็น
    $row['revise_note'] = null;
    if (array_key_exists('report_sent_at', $row) && empty($row['report_sent_at'])) {
        try {
            $rv = $db->prepare("SELECT title, detail, actor, started_at FROM case_events WHERE case_id = ? AND title IN ('" . implode("','", REVISE_TITLES) . "')
                                  AND id > COALESCE((SELECT MAX(id) FROM case_events WHERE case_id = ? AND title = 'รายงานผลการดำเนินการ'), 0)
                                ORDER BY id DESC LIMIT 1");
            $rv->execute([$row['id'], $row['id']]);
            if ($r = $rv->fetch()) $row['revise_note'] = ['text' => trim(preg_replace('/\n— ส่งถึง: .+$/u', '', (string)$r['detail'])), 'by' => $r['actor'], 'at' => $r['started_at'], 'title' => $r['title']];
        } catch (Throwable) {}
    }

    // หัวหน้าธุรการเก็บเรื่องแล้วหรือยัง (หลังออกคำสั่งเสร็จ)
    try {
        $ha = $db->prepare("SELECT 1 FROM case_events WHERE case_id=? AND title IN ('เก็บเรื่องเสร็จสิ้น','ดำเนินการเป็นเรื่องใหม่') LIMIT 1");
        $ha->execute([$row['id']]);
        $row['has_archive'] = (bool)$ha->fetchColumn();
    } catch (Throwable $e) { $row['has_archive'] = false; }

    // เรื่องสืบเนื่อง — ดึงชื่อเรื่องเดิม
    if (!empty($row['origin_case_id'])) {
        try {
            $os = $db->prepare("SELECT subject FROM cases WHERE id = ?");
            $os->execute([$row['origin_case_id']]);
            $row['origin_subject'] = $os->fetchColumn() ?: null;
        } catch (Throwable $e) { $row['origin_subject'] = null; }
    }

    // เรื่องย่อยของกลุ่มร่วมดำเนินการ ↔ เรื่องหลัก
    $row['children'] = [];
    if (array_key_exists('parent_case_id', $row)) {
        try {
            if (!empty($row['parent_case_id'])) {
                $pp = $db->prepare("SELECT subject, assigned_group FROM cases WHERE id = ?");
                $pp->execute([$row['parent_case_id']]);
                $pr = $pp->fetch() ?: [];
                $row['parent_subject'] = $pr['subject'] ?? null;
                $row['parent_group']   = $pr['assigned_group'] ?? null;
            }
            $ch = $db->prepare("SELECT c.id, c.assigned_group, c.status, c.group_recv_no, c.report_sent_at, o.name AS lawyer_name
                                FROM cases c LEFT JOIN officers o ON o.id = c.lawyer_id
                                WHERE c.parent_case_id = ? ORDER BY c.id");
            $ch->execute([$row['id']]);
            $row['children'] = $ch->fetchAll();
            // เส้นเวลาของแต่ละกลุ่มร่วม (แสดงคู่กับเส้นเวลาของกลุ่มหลักในแท็บไทม์ไลน์)
            $kq = $db->prepare('SELECT c.*, o.name AS assignee_name FROM cases c LEFT JOIN officers o ON o.id = c.assignee_id WHERE c.id = ?');
            foreach ($row['children'] as &$kid) {
                try {
                    $kq->execute([$kid['id']]);
                    $kr = $kq->fetch();
                    $kid['steps'] = $kr ? (buildCase($kr, $db)['steps'] ?? []) : [];
                } catch (Throwable $e) { $kid['steps'] = []; }
            }
            unset($kid);
        } catch (Throwable $e) { $row['children'] = []; }
    }

    // cast types
    $row['anon']     = (bool)$row['anon'];
    $row['progress'] = (int)$row['progress'];

    return $row;
}

function calcSla(?string $dueDate, int $totalDays, DateTime $today, string $status): string {
    // เรื่องที่ปิดแล้วหรือปฏิเสธ ให้ใช้ g เสมอ
    if (in_array($status, ['closed', 'rejected'])) return 'g';
    if (!$dueDate) return 'g';
    $due       = new DateTime($dueDate);
    $remaining = (int)$today->diff($due)->days * ($due >= $today ? 1 : -1);
    if ($remaining < 0) return 'r';
    // amber = เหลือน้อยกว่า 25% ของ total days (อย่างน้อย 2 วัน)
    $amber = max(2, (int)ceil($totalDays * 0.25));
    return $remaining <= $amber ? 'a' : 'g';
}

function nextCaseId(PDO $db): string {
    $year = date('Y') + 543;
    try {
        $pfx     = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_prefix'")->fetchColumn();
        $nextSeq = $db->query("SELECT `value` FROM app_settings WHERE `key`='case_id_next_seq'")->fetchColumn();
    } catch (Throwable) { $pfx = null; $nextSeq = null; }
    $pfx    = preg_replace('/[^A-Za-z0-9ก-๙]/', '', $pfx ?: 'CMP');
    $prefix = "{$pfx}-{$year}-";

    if ($nextSeq !== null && $nextSeq !== false && (int)$nextSeq > 0) {
        // ใช้เลขที่กำหนด แล้วล้างค่าออก (ใช้ได้ครั้งเดียว)
        $seq = (int)$nextSeq;
        $db->prepare("DELETE FROM app_settings WHERE `key`='case_id_next_seq'")->execute();
    } else {
        // auto-increment จากเลขล่าสุดใน DB
        $stmt = $db->prepare("SELECT id FROM cases WHERE id LIKE ? AND LENGTH(id) = ? ORDER BY id DESC LIMIT 1");
        $stmt->execute([$prefix . '%', strlen($prefix) + 4]);
        $last = $stmt->fetchColumn();
        $seq  = $last ? ((int)substr($last, strlen($prefix), 4) + 1) : 1;
    }
    return $prefix . str_pad($seq, 4, '0', STR_PAD_LEFT);
}

function generateTrackToken(PDO $db): ?string {
    // graceful: คืน null ถ้าคอลัมน์ยังไม่มี
    try {
        $db->query("SELECT track_token FROM cases LIMIT 1");
    } catch (Throwable) { return null; }
    do {
        $tok = strtoupper(bin2hex(random_bytes(5))); // 10 hex chars
        $ex  = $db->prepare("SELECT id FROM cases WHERE track_token=?");
        $ex->execute([$tok]);
    } while ($ex->fetchColumn());
    return $tok;
}

/* ====== GET /api/cases.php?id=xxx — รายละเอียดสำนวน (สาธารณะ: เฉพาะสถานะ) ====== */
if ($method === 'GET' && $id !== '') {
    $db   = getDB();
    // รองรับทั้ง case_id และ track_token (public)
    $isStaffCheck = !empty($_SESSION['user_id']);
    if (!$isStaffCheck && strlen($id) === 10 && ctype_xdigit($id)) {
        // ค้นหาด้วย track_token
        $stmt = $db->prepare('SELECT c.*, o.name AS assignee_name FROM cases c LEFT JOIN officers o ON o.id = c.assignee_id WHERE c.track_token = ?');
        $stmt->execute([strtoupper($id)]);
    } else {
        $stmt = $db->prepare('SELECT c.*, o.name AS assignee_name FROM cases c LEFT JOIN officers o ON o.id = c.assignee_id WHERE c.id = ?');
        $stmt->execute([$id]);
    }
    $row  = $stmt->fetch();
    if (!$row) err('ไม่พบสำนวน', 404);

    // ตรวจสอบสิทธิ์: ถ้าไม่ใช่เจ้าหน้าที่ ให้เห็นเฉพาะสถานะ
    // คำนวณ SLA dynamic สำหรับ case นี้
    $ss = $db->prepare("SELECT days FROM sla_settings WHERE track = ? AND cat = ?");
    $ss->execute([$row['track'], $row['cat']]);
    $slaDays   = (int)($ss->fetchColumn() ?: 30);
    $slaToday  = new DateTime(date('Y-m-d'));
    $row['sla'] = calcSla($row['due_date'], $slaDays, $slaToday, $row['status']);

    $isStaff = !empty($_SESSION['user_id']);
    if (!$isStaff) {
        $emailOk = false;
        $qEmail  = trim($_GET['email'] ?? '');
        if ($qEmail !== '' && $row['contact'] !== null) {
            $emailOk = strtolower($qEmail) === strtolower($row['contact']);
        }
        // ดึง SLA steps สาธารณะ (เฉพาะที่มี started_at หรือ completed_at)
        $pubSteps = $db->prepare(
            "SELECT ce.step_key, ce.started_at, ce.completed_at, ce.ev_status,
                    COALESCE(ss.label, ce.title) AS label,
                    ss.days_allowed AS sla_days, ss.sort_order
             FROM case_events ce
             LEFT JOIN sla_steps ss ON ss.step_key = ce.step_key AND ss.active = 1
             WHERE ce.case_id = ? AND ce.step_key IS NOT NULL
             ORDER BY COALESCE(ss.sort_order, 999), ce.id"
        );
        $pubSteps->execute([$row['id']]);
        json_out([
            'id'          => $row['id'],
            'track_token' => $row['track_token'] ?? null,
            'status'      => $row['status'],
            'channel'     => $row['channel'],
            'received'    => $row['received_date'],
            'sla'         => $row['sla'],
            'subject'     => $row['subject'],
            'email_ok'    => $emailOk,
            'steps'       => (function () use ($pubSteps, $db, $row) {
                $ov = case_sla_overrides($db, $row['id']);
                $all = array_map(function ($st) use ($ov) {
                    if (isset($ov[$st['step_key']])) $st['sla_days'] = $ov[$st['step_key']];
                    return $st;
                }, $pubSteps->fetchAll());
                // ผู้ร้องเห็นเพียง 3 ขั้น: รับเรื่อง → อยู่ระหว่างการดำเนินการ (รวมขั้นภายในทั้งหมด) → ดำเนินการเสร็จสิ้น
                $first = []; $mid = []; $final = null;
                foreach ($all as $st) {
                    if ($st['step_key'] === 'receive')                          $first[] = $st;
                    elseif (in_array($st['step_key'], ['order', 'ga_order'], true)) $final = $st;
                    else                                                        $mid[] = $st;
                }
                $closed = $row['status'] === 'closed';
                $out = $first;
                if ($mid || $final || $closed) {
                    $starts = array_filter(array_column($mid, 'started_at'));
                    $dones  = array_filter(array_column($mid, 'completed_at'));
                    $allDone = $mid && count(array_filter($mid, fn($m) => $m['ev_status'] === 'done')) === count($mid);
                    $finalOn = $final && $final['ev_status'] !== 'pending';
                    $st = ($allDone || $finalOn || $closed) ? 'done' : ($starts ? 'active' : 'pending');
                    $out[] = [
                        'step_key'     => 'in_progress',
                        'label'        => 'อยู่ระหว่างการดำเนินการ',
                        'ev_status'    => $st,
                        'started_at'   => $starts ? min($starts) : null,
                        'completed_at' => $st === 'done' ? (($dones ? max($dones) : null) ?: ($final['started_at'] ?? null)) : null,
                        'sla_days'     => null,
                        'sort_order'   => 500,
                    ];
                }
                $fDone = ($final && $final['ev_status'] === 'done') || $closed;
                $out[] = [
                    'step_key'     => 'completed',
                    'label'        => 'ดำเนินการเสร็จสิ้น',
                    'ev_status'    => $fDone ? 'done' : 'pending',
                    'started_at'   => $final['started_at'] ?? null,
                    'completed_at' => $fDone ? ($final['completed_at'] ?? null) : null,
                    'sla_days'     => null,
                    'sort_order'   => 999,
                ];
                return $out;
            })(),
        ]);
    }

    audit('view_case', $id);
    json_out(buildCase($row, $db));
}

/* ====== GET /api/cases.php — รายการสำนวน (ต้อง login) ====== */
if ($method === 'GET') {
    $auth = require_auth();
    $db = getDB();

    // ดึง officer_id ของผู้ใช้ปัจจุบัน
    $uInfo = $db->prepare('SELECT officer_id FROM users WHERE id=?');
    $uInfo->execute([$auth['id']]);
    $myOfficerId = $uInfo->fetchColumn();

    // lawyer_id อาจยังไม่ได้ migrate
    $caseColsList = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
    $hasLawyerCol = in_array('lawyer_id', $caseColsList);

    $where  = [];
    $params = [];
    $histJoin = '';
    $histCols = '';
    $isHistory = ($_GET['scope'] ?? '') === 'history';

    if ($isHistory) {
        /* ── เรื่องที่เคยผ่านมือผู้ใช้ (ทุกบทบาท) — รวมเรื่องที่ถูกตีกลับ/ยกเลิก/โอนให้ผู้อื่นแล้ว ──
           แหล่งข้อมูล: การแจ้งเตือนที่ส่งถึง (ไม่ถูกลบ) · ผู้ลงทะเบียน · ผู้เสนอ/ผู้พิจารณา · ผู้ถูกเสนอชื่อ
           งานย่อยที่ได้รับ · การดำเนินการบนเรื่อง (audit_log ไม่รวมการเปิดดู) · ผู้รับผิดชอบปัจจุบัน */
        $uid = (int)$auth['id'];
        $oid = $myOfficerId ? (string)$myOfficerId : '';
        $src = [
            "SELECT n.case_id, 'notified' AS kind, n.created_at AS at FROM notifications n
              WHERE n.user_id = ? AND n.notif_type NOT IN ('circular','delegate')",
            "SELECT c2.id, 'created', c2.created_at FROM cases c2 WHERE c2.created_by = ?",
            "SELECT p.case_id, 'proposed', p.created_at FROM case_task_proposals p WHERE p.proposed_by = ?",
            "SELECT p.case_id, 'reviewed', p.reviewed_at FROM case_task_proposals p WHERE p.reviewed_by = ?",
            "SELECT t.case_id, 'task', COALESCE(t.completed_at, t.created_at) FROM case_tasks t WHERE t.completed_by = ?",
            "SELECT a.target_id, 'acted', a.created_at FROM audit_log a
              WHERE a.user_id = ? AND a.action NOT IN ('view_case','file_download','ai_chat','ai_form_assist') AND a.target_id IS NOT NULL",
        ];
        $hp = [$uid, $uid, $uid, $uid, $uid, $uid];
        if ($oid !== '') {
            $src[] = "SELECT p.case_id, 'proposed_to', p.created_at FROM case_task_proposals p WHERE p.proposed_officer = ? OR p.final_officer = ?";
            $src[] = "SELECT t.case_id, 'task', t.created_at FROM case_tasks t WHERE t.officer_id = ?";
            $src[] = "SELECT c3.id, 'current', c3.created_at FROM cases c3 WHERE c3.assignee_id = ?" . ($hasLawyerCol ? ' OR c3.lawyer_id = ?' : '');
            array_push($hp, $oid, $oid, $oid, $oid);
            if ($hasLawyerCol) $hp[] = $oid;
        }
        $histJoin = ' JOIN (SELECT case_id AS hid, MIN(at) AS first_at, MAX(at) AS last_at, GROUP_CONCAT(DISTINCT kind) AS kinds FROM ('
                  . implode(' UNION ALL ', $src) . ') hx GROUP BY case_id) h ON h.hid = c.id';
        $histCols = ', h.first_at AS involved_first, h.last_at AS involved_last, h.kinds AS involved_kinds';
        $params = $hp;
        // ยังรับผิดชอบอยู่หรือไม่ (ผู้รับผิดชอบ/นิติกรปัจจุบัน)
        $histCols .= $oid !== ''
            ? ', (c.assignee_id = ' . $db->quote($oid) . ($hasLawyerCol ? ' OR c.lawyer_id = ' . $db->quote($oid) : '') . ') AS still_mine'
            : ', 0 AS still_mine';
    }

    // กรองตาม role
    if ($isHistory) {
        // ไม่กรองตามบทบาท — จำกัดด้วยประวัติการผ่านมือ (JOIN h) แล้ว
    } elseif ($auth['role'] === 'head_secretary' && ($_GET['scope'] ?? '') === 'all') {
        // หัวหน้าธุรการสืบค้นสำนวนได้ทุกเรื่อง (หน้าคลังสำนวน) — ไม่กรอง
    } elseif ($auth['role'] === 'head_secretary') {
        // หัวหน้าธุรการ: เห็นสำนวนที่ยังไม่ได้มอบหมาย + เรื่องที่ดำเนินการเสร็จแล้ว (รอเก็บเรื่อง/เรื่องใหม่)
        // (เรื่องที่ ผอ.สำนักส่งตรงถึง ผอ.กลุ่มแล้ว อาจไม่มี assignee — ไม่ต้องแสดงในคิวเกษียน)
        $where[] = "((c.assignee_id IS NULL AND c.status NOT IN ('assigned','investigating','reporting')) OR c.status = 'closed')";
    } elseif (in_array($auth['role'], ['officer', 'secretary', 'clerk'], true)) {
        // เจ้าหน้าที่/ธุรการทั่วไป: เห็นสำนวนที่มอบหมายให้ตัวเอง (ในฐานะ clerk ผู้รับผิดชอบ)
        // หรือในฐานะนิติกรผู้ดำเนินการ — แต่เห็นได้เฉพาะเมื่อ clerk กด "เสร็จแล้ว" ในขั้น "มอบหมายนิติกร" (step_key=assign)
        // + เรื่องที่ตัวเองเป็นผู้นำเข้า/ลงทะเบียน (created_by) แม้ยังไม่ได้มอบหมาย
        $cond = ['c.created_by = ?'];
        $params[] = (int)$auth['id'];
        if ($myOfficerId) {
            $cond[] = 'c.assignee_id = ?';
            $params[] = $myOfficerId;
            if ($hasLawyerCol) {
                $cond[] = "(c.lawyer_id = ? AND EXISTS (
                    SELECT 1 FROM case_events ce
                    WHERE ce.case_id = c.id AND ce.step_key = 'assign' AND ce.ev_status = 'done'
                ))";
                $params[] = $myOfficerId;
            }
        }
        $where[] = '(' . implode(' OR ', $cond) . ')';
    }
    // admin, dir_legal, dir_admin, deputy_secretary, secretary ระดับสูง: เห็นทุกสำนวน

    if (!empty($_GET['track'])) {
        $where[] = 'c.track = ?';
        $params[] = $_GET['track'];
    }
    if (!empty($_GET['status'])) {
        $where[] = 'c.status = ?';
        $params[] = $_GET['status'];
    }
    if (!empty($_GET['q'])) {
        $hasOrig = (bool)$db->query("SHOW COLUMNS FROM cases LIKE 'orig_doc_no'")->fetch();
        $where[] = '(c.subject LIKE ? OR c.id LIKE ? OR c.reg_number LIKE ? OR c.agency LIKE ?' . ($hasOrig ? ' OR c.orig_doc_no LIKE ?' : '') . ')';
        $like = '%' . $_GET['q'] . '%';
        array_push($params, $like, $like, $like, $like);
        if ($hasOrig) $params[] = $like;
    }

    /* ── exec drill-down filters ── */
    $active_st = "('received','screening','case','assigned','investigating','reporting')";
    $today_str = date('Y-m-d');
    $days_col  = "COALESCE(c.received_date, DATE(c.created_at))";

    if (!empty($_GET['drill'])) {
        switch ($_GET['drill']) {
            case 'due_today':
                $where[] = "c.status IN $active_st AND c.due_date = ?";
                $params[] = $today_str;
                break;
            case 'overdue':
                $where[] = "c.status IN $active_st AND c.due_date < ?";
                $params[] = $today_str;
                break;
            case 'not_started':
                $where[] = "c.status = 'received'";
                break;
            case 'pending30':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) > 30 AND DATEDIFF(?, $days_col) <= 60";
                $params[] = $today_str; $params[] = $today_str;
                break;
            case 'pending60':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) > 60 AND DATEDIFF(?, $days_col) <= 90";
                $params[] = $today_str; $params[] = $today_str;
                break;
            case 'pending90':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) > 90";
                $params[] = $today_str;
                break;
            case 'aging_0_15':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) BETWEEN 0 AND 15";
                $params[] = $today_str;
                break;
            case 'aging_16_30':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) BETWEEN 16 AND 30";
                $params[] = $today_str;
                break;
            case 'aging_31_60':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) BETWEEN 31 AND 60";
                $params[] = $today_str;
                break;
            case 'aging_61_90':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) BETWEEN 61 AND 90";
                $params[] = $today_str;
                break;
            case 'aging_90plus':
                $where[] = "c.status IN $active_st AND DATEDIFF(?, $days_col) > 90";
                $params[] = $today_str;
                break;
            case 'sla_r':
                // overdue: due_date < today
                $where[] = "c.status IN $active_st AND c.due_date IS NOT NULL AND c.due_date < ?";
                $params[] = $today_str;
                break;
            case 'sla_a':
                // amber: due_date >= today AND remaining <= GREATEST(2, CEIL(sla_days*0.25))
                $where[] = "c.status IN $active_st
                    AND c.due_date >= ?
                    AND DATEDIFF(c.due_date, ?) <= GREATEST(2, CEIL(COALESCE(ss.days, 30) * 0.25))";
                $params[] = $today_str; $params[] = $today_str;
                break;
            case 'sla_g':
                // green: due_date IS NULL OR remaining > GREATEST(2, CEIL(sla_days*0.25))
                $where[] = "c.status IN $active_st
                    AND (c.due_date IS NULL
                         OR DATEDIFF(c.due_date, ?) > GREATEST(2, CEIL(COALESCE(ss.days, 30) * 0.25)))";
                $params[] = $today_str;
                break;
        }
    }

    if (!empty($_GET['officer'])) {
        $where[] = 'c.assignee_id = ?';
        $params[] = $_GET['officer'];
    }
    if (!empty($_GET['cat'])) {
        $where[] = 'c.cat = ?';
        $params[] = $_GET['cat'];
    }
    if (!empty($_GET['agency'])) {
        $where[] = 'c.agency = ?';
        $params[] = $_GET['agency'];
    }

    $lawyerCol = in_array('lawyer_id', $caseColsList) ? 'c.lawyer_id AS lawyer' : 'NULL AS lawyer';
    $groupCol  = in_array('assigned_group', $caseColsList) ? 'c.assigned_group' : 'NULL AS assigned_group';
    $recvCol   = in_array('group_recv_no', $caseColsList) ? 'c.group_recv_no' : 'NULL AS group_recv_no';
    $coCol     = in_array('co_groups', $caseColsList)     ? 'c.co_groups'     : 'NULL AS co_groups';
    $parCol    = in_array('parent_case_id', $caseColsList)
        ? "c.parent_case_id, (SELECT GROUP_CONCAT(k.assigned_group SEPARATOR '|') FROM cases k WHERE k.parent_case_id = c.id) AS child_groups"
        : 'NULL AS parent_case_id, NULL AS child_groups';
    $hasExt    = in_array('ext_sent_at', $caseColsList);
    $extCol    = $hasExt ? 'c.ext_agency, c.ext_sent_at, c.ext_dispatched_at' : 'NULL AS ext_agency, NULL AS ext_sent_at, NULL AS ext_dispatched_at';
    $rptNoteCol = in_array('report_note', $caseColsList)    ? 'c.report_note'    : 'NULL AS report_note';
    $rptSentCol = in_array('report_sent_at', $caseColsList) ? 'c.report_sent_at' : 'NULL AS report_sent_at';
    // วันที่เสร็จสิ้น (ปิดเรื่อง) = เวลาปิดขั้นออกคำสั่ง/สั่งการ — สำหรับกราฟรายเดือน
    $evColsList = $db->query("SHOW COLUMNS FROM case_events")->fetchAll(PDO::FETCH_COLUMN);
    $closedCol  = (in_array('step_key', $evColsList) && in_array('completed_at', $evColsList))
        ? "(SELECT MAX(ce.completed_at) FROM case_events ce WHERE ce.case_id = c.id AND ce.step_key IN ('order','ga_order') AND ce.completed_at IS NOT NULL) AS closed_at"
        : "NULL AS closed_at";
    $origCol = (bool)$db->query("SHOW COLUMNS FROM cases LIKE 'orig_doc_no'")->fetch() ? 'c.orig_doc_no' : 'NULL AS orig_doc_no';
    $sql = "SELECT c.id, c.reg_number AS reg, $origCol, c.subject, c.track, c.cat, c.channel,
                   c.cls, c.status, c.priority, c.anon, c.complainant, c.contact,
                   c.agency, c.assignee_id AS assignee, $lawyerCol, $groupCol, $recvCol, $coCol, $parCol, $extCol,
                   $rptNoteCol, $rptSentCol, $closedCol,
                   EXISTS(SELECT 1 FROM case_events ae WHERE ae.case_id = c.id AND ae.title IN ('เก็บเรื่องเสร็จสิ้น','ดำเนินการเป็นเรื่องใหม่')) AS has_archive,
                   (SELECT MAX(bs.started_at) FROM case_events bs WHERE bs.case_id = c.id AND bs.step_key IN ('propose_boss','ga_propose_boss')
                      AND bs.started_at IS NOT NULL AND c.status NOT IN ('closed','rejected') " . ($hasExt ? 'AND c.ext_sent_at IS NULL' : '') . "
                      AND NOT EXISTS(SELECT 1 FROM case_events od WHERE od.case_id = c.id AND od.step_key IN ('order','ga_order') AND od.ev_status = 'done')) AS boss_since,
                   c.progress, c.received_date AS received, c.due_date AS due,
                   COALESCE(ss.days, 30) AS sla_days $histCols
            FROM cases c
            LEFT JOIN sla_settings ss ON ss.track = c.track AND ss.cat = c.cat"
         . $histJoin
         . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
         . ($isHistory ? ' ORDER BY h.last_at DESC' : ' ORDER BY c.created_at DESC');

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $today = new DateTime(date('Y-m-d'));
    foreach ($rows as &$r) {
        $r['anon']        = (bool)$r['anon'];
        $r['has_archive'] = (bool)$r['has_archive'];
        if ($isHistory) {
            $r['still_mine']     = (bool)$r['still_mine'];
            $r['involved_kinds'] = array_values(array_filter(explode(',', (string)$r['involved_kinds'])));
        }
        $r['progress'] = (int)$r['progress'];
        $r['co_groups'] = cgtsCoGroups($r['co_groups'] ?? null);
        $r['child_groups'] = array_values(array_filter(explode('|', (string)($r['child_groups'] ?? ''))));
        // คำนวณ SLA แบบ dynamic จาก due_date + sla_days
        $r['sla'] = calcSla($r['due'], (int)$r['sla_days'], $today, $r['status']);
        unset($r['sla_days']);
    }

    json_out($rows);
}

/* ====== POST /api/cases.php — สร้างเรื่องใหม่ ====== */
if ($method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true) ?? [];
    $db   = getDB();

    $isStaff   = !empty($_SESSION['user_id']);
    $createdBy = $isStaff ? $_SESSION['user_id'] : null;

    // Validate required fields
    $subject = trim($body['subject'] ?? '');
    $track   = $body['track'] ?? '';
    $cat     = $body['cat'] ?? '';
    $validTracks = ['discipline','legal','general'];
    // public form ไม่ต้องระบุ track (หัวหน้าธุรการระบุเอง); staff ยังต้องระบุ
    if (!$subject) err('ข้อมูลไม่ครบถ้วน');
    if ($isStaff && !in_array($track, $validTracks, true)) err('ข้อมูลไม่ครบถ้วน');
    if (!$isStaff && $track !== '' && !in_array($track, $validTracks, true)) $track = '';
    $track = $track !== '' ? $track : null;
    $cat   = $cat   !== '' ? $cat   : null;

    // สำนวนทดสอบ (admin เท่านั้น — ใช้โดยผู้ช่วย AI): เลขลงท้าย -TEST ไม่นับปนกับเลขจริง + ชื่อมี "(ทดสอบ)"
    $isTest = $isStaff && !empty($body['is_test']) && ($_SESSION['role'] ?? '') === 'admin';
    if ($isTest && mb_strpos($subject, '(ทดสอบ)') === false) $subject = '(ทดสอบ) ' . $subject;

    $thYear = date('Y') + 543;
    $newId  = $isTest ? next_test_case_id($db) : nextCaseId($db);
    $trackToken = generateTrackToken($db); // null ถ้ายังไม่ได้ migrate
    $channel = $isStaff ? ($body['channel'] ?? 'หนังสือราชการ') : ('เว็บไซต์ (' . (($body['identity'] ?? '') === 'anon' ? 'ไม่ประสงค์ออกนาม' : 'ยืนยันตัวตน') . ')');
    $anon    = (($body['identity'] ?? '') === 'anon') ? 1 : 0;
    $cls     = $body['cls'] ?? 'public';
    $today   = date('Y-m-d');

    if ($trackToken !== null) {
        $db->prepare(
            'INSERT INTO cases (id, track_token, subject, track, cat, channel, cls, status, priority, anon,
                                complainant, contact, agency, detail, created_by, received_date)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )->execute([
            $newId, $trackToken, $subject, $track, $cat, $channel, $cls,
            'received',
            $body['priority'] ?? 'ปกติ',
            $anon,
            $anon ? 'ไม่ประสงค์ออกนาม' : ($body['name'] ?? null),
            $body['email'] ?? ($body['contact'] ?? null),
            $body['agency'] ?? null,
            $body['detail'] ?? null,
            $createdBy,
            $today,
        ]);
    } else {
        $db->prepare(
            'INSERT INTO cases (id, subject, track, cat, channel, cls, status, priority, anon,
                                complainant, contact, agency, detail, created_by, received_date)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )->execute([
            $newId, $subject, $track, $cat, $channel, $cls,
            'received',
            $body['priority'] ?? 'ปกติ',
            $anon,
            $anon ? 'ไม่ประสงค์ออกนาม' : ($body['name'] ?? null),
            $body['email'] ?? ($body['contact'] ?? null),
            $body['agency'] ?? null,
            $body['detail'] ?? null,
            $createdBy,
            $today,
        ]);
    }

    // เลขหนังสือเดิม (ไม่บังคับ) — เลขทะเบียนของเอกสารต้นทาง
    $origNo = mb_substr(trim((string)($body['orig_doc_no'] ?? '')), 0, 100);
    if ($isStaff && $origNo !== '') {
        try { $db->prepare('UPDATE cases SET orig_doc_no = ? WHERE id = ?')->execute([$origNo, $newId]); } catch (Throwable) {}
    }

    // auto-event
    $db->prepare(
        'INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order)
         VALUES (?,?,?,?,?,?,?,?)'
    )->execute([
        $newId,
        $isStaff ? 'นำเข้าเรื่องจากเอกสาร' : 'รับเรื่องผ่านเว็บไซต์',
        $isStaff ? 'เจ้าหน้าที่นิติการ' : 'ระบบอัตโนมัติ',
        date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear . ' ' . date('H:i'),
        'ออกรหัสติดตาม ' . $newId,
        'done', 'inbox', 1,
    ]);

    // ย้ายไฟล์ชั่วคราวที่อัปโหลดพร้อมฟอร์ม
    $tmpFiles = $body['tmp_files'] ?? [];
    if ($tmpFiles && is_array($tmpFiles)) {
        $insFile = $db->prepare(
            'INSERT INTO case_files (case_id, filename, stored_name, size_label, cls) VALUES (?,?,?,?,?)'
        );
        $tmpDir  = __DIR__ . '/../uploads/tmp/';
        $destDir = __DIR__ . '/../uploads/';
        foreach ($tmpFiles as $tf) {
            $tmpName  = $tf['tmp']  ?? '';
            $origName = $tf['orig'] ?? '';
            $sizeLabel = $tf['size'] ?? '';
            // ตรวจความปลอดภัย: ชื่อต้องเป็น hex32.ext เท่านั้น
            if (!preg_match('/^[0-9a-f]{32}\.[a-z]{2,4}$/', $tmpName)) continue;
            $src = $tmpDir . $tmpName;
            if (!file_exists($src)) continue;
            rename($src, $destDir . $tmpName);
            $insFile->execute([$newId, $origName, $tmpName, $sizeLabel, 'public']);
        }
    }

    // เริ่ม SLA ขั้น "รับเรื่อง" อัตโนมัติ
    startSlaStep($db, $newId, 'receive');

    // ส่งอีเมลยืนยันให้ผู้ยื่น (ถ้า MAIL_ENABLED และมีอีเมล)
    $contactEmail = $body['email'] ?? ($body['contact'] ?? null);
    if ($contactEmail && !$isStaff) {
        if (!function_exists('sendMail')) @require_once __DIR__ . '/../config/mail.php';
        if (function_exists('sendMail')) {
            $displayToken = $trackToken ?: $newId;
            $trackUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http')
                        . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost')
                        . (dirname($_SERVER['SCRIPT_NAME'] ?? '', 2)) . '/?view=track&ticket=' . urlencode($displayToken);
            $html = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body style="font-family:sans-serif;background:#f5f4f2;margin:0;padding:32px 0">'
                  . '<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">'
                  . '<div style="background:#7a1e2e;padding:24px 28px"><h1 style="color:#fff;margin:0;font-size:20px">ระบบบริหารงานนิติการ · สอศ.</h1></div>'
                  . '<div style="padding:28px">'
                  . '<p style="margin:0 0 8px;font-size:15px">ระบบได้รับเรื่องของท่านเรียบร้อยแล้ว</p>'
                  . '<p style="margin:0 0 20px;color:#666;font-size:14px">กรุณาบันทึกรหัสติดตามด้านล่างไว้ เพื่อใช้ตรวจสอบสถานะเรื่องของท่าน</p>'
                  . '<div style="background:#f5f4f2;border-radius:8px;padding:18px 20px;margin-bottom:20px">'
                  . '<div style="font-size:12px;color:#888;margin-bottom:6px">รหัสติดตามเรื่อง (Ticket Code)</div>'
                  . '<div style="font-size:26px;font-weight:700;font-family:monospace;color:#7a1e2e;letter-spacing:.05em">' . htmlspecialchars($displayToken) . '</div>'
                  . '</div>'
                  . '<a href="' . htmlspecialchars($trackUrl) . '" style="display:inline-block;background:#7a1e2e;color:#fff;text-decoration:none;padding:11px 22px;border-radius:7px;font-size:14px;font-weight:600">ติดตามสถานะเรื่อง</a>'
                  . '<p style="margin:20px 0 0;font-size:12px;color:#aaa">อีเมลนี้ส่งจากระบบอัตโนมัติ กรุณาอย่าตอบกลับ</p>'
                  . '</div></div></body></html>';
            @sendMail($contactEmail, '', 'รับเรื่องของท่านแล้ว — รหัสติดตาม ' . $displayToken, $html);
        }
    }

    audit('create_case', $newId);
    $out = ['id' => $newId];
    if ($trackToken !== null) $out['track_token'] = $trackToken;
    json_out($out, 201);
}

/* ====== PATCH /api/cases.php — อัปเดตสำนวน (staff only) ====== */
if ($method === 'PATCH') {
    $auth = require_auth();
    $db   = getDB();
    $body = json_decode(file_get_contents('php://input'), true) ?? [];

    if (!$id) err('ต้องระบุ id');

    // SLA เฉพาะเรื่อง {step_key: วัน|null} — null/ว่าง/เท่าค่าระบบ = กลับไปใช้ค่าเริ่มต้น
    if (array_key_exists('sla_override', $body)) {
        if (!in_array($auth['role'], SLA_EDIT_ROLES, true)) err('ไม่มีสิทธิ์ปรับ SLA ของเรื่อง', 403);
        $in = is_array($body['sla_override']) ? $body['sla_override'] : [];
        $defaults = [];
        foreach ($db->query('SELECT step_key, label, days_allowed FROM sla_steps')->fetchAll() as $r) $defaults[$r['step_key']] = $r;
        $old = case_sla_overrides($db, $id);
        $new = [];
        foreach ($in as $k => $v) {
            if (!isset($defaults[$k]) || $v === null || $v === '') continue;
            $d = (int)$v;
            if ($d < 1 || $d > 3650) err('จำนวนวันต้องอยู่ระหว่าง 1 ถึง 3650');
            if ($d !== (int)$defaults[$k]['days_allowed']) $new[$k] = $d;
        }
        $db->prepare('UPDATE cases SET sla_override = ? WHERE id = ?')->execute([$new ? json_encode($new) : null, $id]);
        $chg = [];
        foreach (array_unique(array_merge(array_keys($old), array_keys($new))) as $k) {
            $from = $old[$k] ?? (int)($defaults[$k]['days_allowed'] ?? 0);
            $to   = $new[$k] ?? (int)($defaults[$k]['days_allowed'] ?? 0);
            if ($from !== $to) $chg[] = ($defaults[$k]['label'] ?? $k) . " {$from}→{$to} วัน";
        }
        if ($chg) audit('case_sla_override', $id, implode(', ', $chg));
        if (count($body) === 1) {
            $st = $db->prepare('SELECT c.*, o.name AS assignee_name FROM cases c LEFT JOIN officers o ON o.id = c.assignee_id WHERE c.id = ?');
            $st->execute([$id]);
            json_out(buildCase($st->fetch(), $db));
        }
    }

    $allowed = ['status','assignee_id','progress','sla','reg_number','due_date','priority','cls'];
    // lawyer_id รองรับเฉพาะถ้ามีคอลัมน์ (graceful ก่อน migrate)
    $caseCols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
    if (in_array('lawyer_id', $caseCols)) $allowed[] = 'lawyer_id';
    $hasLawyerNote = in_array('lawyer_note', $caseCols);
    $hasLawyerSent = in_array('lawyer_sent_at', $caseCols);

    // สถานะการส่งเรื่องปัจจุบัน (ใช้ล็อกการเปลี่ยนนิติกร)
    $alreadySent = false;
    if ($hasLawyerSent) {
        $sc = $db->prepare('SELECT lawyer_sent_at, lawyer_id FROM cases WHERE id = ?');
        $sc->execute([$id]);
        $scRow = $sc->fetch();
        $alreadySent = !empty($scRow['lawyer_sent_at']);
    }

    // ผอ.กลุ่ม มอบหมาย/ส่งเรื่องให้นิติกรได้เฉพาะเรื่องของกลุ่มตน (กลุ่มร่วมดำเนินการ → ใช้เรื่องย่อยของกลุ่มตน)
    if ((array_key_exists('lawyer_id', $body) || !empty($body['lawyer_send'])) && is_dir_legal($auth['role'])) {
        $gc = $db->prepare('SELECT assigned_group FROM cases WHERE id = ?');
        $gc->execute([$id]);
        if (!can_lead_case($db, $auth, ['assigned_group' => $gc->fetchColumn() ?: null]))
            err('เรื่องนี้อยู่ในความรับผิดชอบของกลุ่มอื่น — กลุ่มร่วมดำเนินการให้มอบหมายจากเรื่องย่อยของกลุ่มตน', 403);
    }

    // ถ้าเรื่องถูกส่งให้นิติกรแล้ว ห้ามเปลี่ยนนิติกรผู้ดำเนินการอีก
    if ($alreadySent && array_key_exists('lawyer_id', $body)) {
        err('เรื่องนี้ถูกส่งให้นิติกรแล้ว ไม่สามารถเปลี่ยนนิติกรผู้ดำเนินการได้', 409);
    }

    $set = [];
    $params = [];
    foreach ($allowed as $col) {
        if (array_key_exists($col, $body)) {
            $set[] = "$col = ?";
            if ($col === 'assignee_id')   $params[] = $body['assignee'] ?? null;
            elseif ($col === 'lawyer_id') $params[] = $body['lawyer_id'] ?: null;
            else                          $params[] = $body[$col];
        }
    }
    // มอบหมาย/เปลี่ยนนิติกร → บันทึกข้อสั่งการ + ผู้สั่ง + เวลา (ยังไม่ส่ง)
    if (array_key_exists('lawyer_id', $body) && $hasLawyerNote) {
        $set[]    = 'lawyer_note = ?';
        $params[] = trim($body['lawyer_note'] ?? '') ?: null;
        $set[]    = 'lawyer_note_by = ?';
        $params[] = (int)$auth['id'];
        $set[]    = 'lawyer_note_at = NOW()';
    }
    // ส่งเรื่องไปให้นิติกร → ตั้งเวลา sent (ล็อก)
    $doSend = !empty($body['lawyer_send']) && $hasLawyerSent;
    if ($doSend) {
        if (empty($scRow['lawyer_id'])) err('ยังไม่ได้มอบหมายนิติกรผู้ดำเนินการ', 422);
        if ($alreadySent)               err('เรื่องนี้ถูกส่งให้นิติกรแล้ว', 409);
        $set[] = 'lawyer_sent_at = NOW()';
    }
    // handle assignee alias
    if (isset($body['assignee'])) {
        $set[]    = 'assignee_id = ?';
        $params[] = $body['assignee'] ?: null;
    }

    if (!$set) err('ไม่มีข้อมูลที่จะอัปเดต');

    $params[] = $id;
    $db->prepare('UPDATE cases SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($params);

    // บันทึก event + แจ้งเตือนถ้าเปลี่ยน assignee
    if (isset($body['assignee'])) {
        $newAssignee = $body['assignee'] ?: null;
        // หาชื่อนิติกร
        $stmt = $db->prepare('SELECT name FROM officers WHERE id = ?');
        $stmt->execute([$newAssignee]);
        $oname = $stmt->fetchColumn() ?: 'ยังไม่ระบุ';
        $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id = ?');
        $maxOrd->execute([$id]);
        $ord = $maxOrd->fetchColumn();
        $thYear = date('Y') + 543;
        $db->prepare(
            'INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order)
             VALUES (?,?,?,?,?,?,?,?)'
        )->execute([$id, 'แต่งตั้งผู้สอบสวน', 'ระบบ',
            date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
            'มอบหมาย ' . $oname, 'done', 'gavel', $ord]);

        // แจ้งเตือน in-system ให้นิติกรที่ได้รับมอบหมาย
        if ($newAssignee) {
            $uStmt = $db->prepare('SELECT id, display_name FROM users WHERE officer_id = ? AND active = 1 LIMIT 1');
            $uStmt->execute([$newAssignee]);
            $assignedUser = $uStmt->fetch();
            if ($assignedUser) {
                $cStmt = $db->prepare('SELECT subject FROM cases WHERE id = ?');
                $cStmt->execute([$id]);
                $subj = mb_substr($cStmt->fetchColumn() ?: $id, 0, 60);
                $db->prepare("
                    INSERT INTO notifications (user_id, case_id, notif_type, title, body)
                    VALUES (?,?,?,?,?)
                ")->execute([
                    (int)$assignedUser['id'], $id, 'assigned',
                    "📋 ได้รับมอบหมายสำนวนใหม่: {$subj}",
                    "สำนวน {$id} ถูกมอบหมายให้คุณดำเนินการ",
                ]);
            }
        }
    }

    // ส่งเรื่องไปให้นิติกรผู้ดำเนินการ → บันทึก timeline event + แจ้งเตือน (ครั้งเดียว ตอนกด "ส่งเรื่อง")
    if ($doSend) {
        $lq = $db->prepare('SELECT c.lawyer_id, c.lawyer_note, o.name AS lname
                            FROM cases c LEFT JOIN officers o ON o.id = c.lawyer_id WHERE c.id = ?');
        $lq->execute([$id]);
        $lrow      = $lq->fetch();
        $newLawyer = $lrow['lawyer_id'] ?? null;
        $lname     = $lrow['lname'] ?: $newLawyer;
        $lnote     = trim($lrow['lawyer_note'] ?? '');
        if ($newLawyer) {
            $actorLabel = is_dir_legal($auth['role'] ?? '') ? 'ผอ.กลุ่ม' : 'เจ้าหน้าที่ผู้รับผิดชอบ';
            $detail = 'ส่งเรื่องให้ ' . $lname . ' ดำเนินการ'
                    . ($lnote !== '' ? ' — ข้อสั่งการ: ' . $lnote : '');

            $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id = ?');
            $maxOrd->execute([$id]);
            $ord = $maxOrd->fetchColumn();
            $thYear = date('Y') + 543;
            $db->prepare(
                'INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order)
                 VALUES (?,?,?,?,?,?,?,?)'
            )->execute([$id, 'ส่งเรื่องให้นิติกรผู้ดำเนินการ', $actorLabel,
                date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
                $detail, 'done', 'gavel', $ord]);

            // แจ้งเตือนนิติกรที่ได้รับมอบหมาย
            $uStmt = $db->prepare('SELECT id FROM users WHERE officer_id = ? AND active = 1 LIMIT 1');
            $uStmt->execute([$newLawyer]);
            $lawyerUser = $uStmt->fetch();
            if ($lawyerUser) {
                $cStmt = $db->prepare('SELECT subject FROM cases WHERE id = ?');
                $cStmt->execute([$id]);
                $subj = mb_substr($cStmt->fetchColumn() ?: $id, 0, 60);
                $nbody = "สำนวน {$id} ถูกส่งให้คุณดำเนินการ"
                       . ($lnote !== '' ? "\nข้อสั่งการ: {$lnote}" : '');
                $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
                   ->execute([(int)$lawyerUser['id'], $id, 'assigned',
                       "⚖️ ได้รับมอบหมายเป็นนิติกรผู้ดำเนินการ: {$subj}",
                       $nbody]);
            }
        }
    }

    // มอบหมาย clerk → เริ่มขั้น "เสนอ ผอ.กลุ่ม / เสนอหัวหน้าธุรการ" อัตโนมัติ (ตามสายของเรื่อง)
    if (isset($body['assignee']) && ($body['assignee'] ?? null)) {
        try { startSlaStep($db, $id, slaKeyForCase($db, $id, 'propose_group')); } catch (Throwable) {}
    }

    // sync SLA calendar event เมื่อเปลี่ยน assignee หรือ status
    if (isset($body['assignee']) || isset($body['assignee_id']) || isset($body['status'])) {
        try { syncSlaCalEvent($db, $id, (int)$auth['id']); } catch (Throwable) {}
    }

    audit('update_case', $id, json_encode($body, JSON_UNESCAPED_UNICODE));

    // ดึงข้อมูลล่าสุด
    $stmt = $db->prepare('SELECT c.*, o.name AS assignee_name FROM cases c LEFT JOIN officers o ON o.id = c.assignee_id WHERE c.id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    json_out(buildCase($row, $db));
}

/* ====== DELETE /api/cases.php?id=xxx — ลบสำนวน (admin เท่านั้น) ====== */
if ($method === 'DELETE' && $id !== '') {
    $auth = require_auth();
    if ($auth['role'] !== 'admin') err('เฉพาะ admin เท่านั้นที่ลบสำนวนได้', 403);

    $db = getDB();

    // ตรวจว่าสำนวนมีอยู่จริง
    $stmt = $db->prepare('SELECT id, reg_number FROM cases WHERE id = ?');
    $stmt->execute([$id]);
    $case = $stmt->fetch();
    if (!$case) err('ไม่พบสำนวน', 404);

    // ยืนยันเลขรับสำนวน
    $body    = json_decode(file_get_contents('php://input'), true) ?? [];
    $confirm = trim($body['confirm_reg'] ?? '');
    $reg     = trim($case['reg_number'] ?? '');
    // fallback: ยอมรับ case ID เมื่อไม่มีเลขรับ (reg ว่างหรือ —)
    $expected = ($reg !== '' && $reg !== '—') ? $reg : $case['id'];
    if ($confirm === '' || $confirm !== $expected) {
        err('ข้อมูลยืนยันไม่ตรง ไม่สามารถลบได้', 422);
    }

    // ลบข้อมูลที่เกี่ยวข้องทั้งหมด (cascade)
    $db->prepare('DELETE FROM case_files  WHERE case_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM case_events WHERE case_id = ?')->execute([$id]);
    $db->prepare('DELETE FROM cases       WHERE id = ?')->execute([$id]);

    audit('delete_case', $id, "ลบโดย {$auth['username']} ยืนยันด้วยเลขรับ {$confirm}");
    json_out(['ok' => true, 'deleted' => $id]);
}

err('Method not allowed', 405);
