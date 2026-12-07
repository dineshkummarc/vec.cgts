<?php
/* ============================================================
   api/_group_receipt_lib.php — ออกเลขรับภายในกลุ่ม (ใช้ร่วม: group_receipt.php, proposals.php)
   ============================================================ */

/* หา group record จากชื่อกลุ่มที่ได้รับมอบหมายของ case */
function groupForCase(PDO $db, string $caseId): array {
    $cs = $db->prepare("SELECT assigned_group FROM cases WHERE id = ?");
    $cs->execute([$caseId]);
    $row = $cs->fetch();
    if (!$row) err('ไม่พบสำนวน', 404);
    $gname = trim($row['assigned_group'] ?? '');
    if ($gname === '') err('subjectนี้ยังไม่ได้ระบุกลุ่มที่ได้รับมอบหมาย');

    $hasPfx = in_array('recv_prefix', $db->query("SHOW COLUMNS FROM `groups`")->fetchAll(PDO::FETCH_COLUMN), true);
    $sel = $hasPfx ? 'g.recv_prefix' : "NULL AS recv_prefix";
    $g = $db->prepare("SELECT g.id, g.name, g.leader_id, $sel, u.display_name AS leader_name, u.officer_id AS leader_officer_id
                       FROM `groups` g LEFT JOIN users u ON u.id = g.leader_id WHERE g.name = ? LIMIT 1");
    $g->execute([$gname]);
    $grp = $g->fetch();
    if (!$grp) err('ไม่พบกลุ่ม "' . $gname . '" ในระบบ');
    return $grp;
}

/** ลำดับเลขรับNextของกลุ่ม — subjectทดสอบ ($test) ใช้ลำดับแยก ไม่ปนกับเลขรับจริง */
function nextGroupSeq(PDO $db, int $groupId, int $year, bool $test = false): int {
    try {
        $s = $db->prepare("SELECT COALESCE(MAX(seq),0)+1 FROM group_receipts WHERE group_id = ? AND year = ? AND is_test = ?");
        $s->execute([$groupId, $year, $test ? 1 : 0]);
    } catch (Throwable) {   // ยังไม่ได้ migrate คอลัมน์ is_test
        $s = $db->prepare("SELECT COALESCE(MAX(seq),0)+1 FROM group_receipts WHERE group_id = ? AND year = ?");
        $s->execute([$groupId, $year]);
    }
    $seq = (int)$s->fetchColumn();
    if ($test) return $seq;
    // override จากหน้าจัดการข้อมูลทดสอบ (ตั้งเลขNextเอง) — ใช้เมื่อมากกว่าเลขปกติ
    try {
        $ov = $db->prepare("SELECT `value` FROM app_settings WHERE `key` = ?");
        $ov->execute(["group_recv_next_seq_{$groupId}_{$year}"]);
        $val = $ov->fetchColumn();
        if ($val !== false && $val !== null && (int)$val >= $seq) $seq = (int)$val;
    } catch (Throwable) {}
    return $seq;
}

function fmtRecvNo(?string $prefix, int $year, int $seq, bool $test = false): string {
    $pfx = preg_replace('/[^A-Za-z0-9ก-๙]/u', '', $prefix ?: 'GRP');
    return $pfx . '-' . $year . '-' . str_pad((string)$seq, 5, '0', STR_PAD_LEFT) . ($test ? CGTS_TEST_SUFFIX : '');
}

/**
 * ออกเลขรับภายในกลุ่ม + event ไทม์ไลน์ + แจ้งเตือนหัวหน้ากลุ่ม + เดิน SLA (เสนอ ผอ.กลุ่ม → มอบหมาย)
 * @return array [recv_no, seq, group]
 */
function issueGroupReceipt(PDO $db, string $caseId, ?string $note, int $userId,
                           string $evTitle = 'เกษียนsubjectถึงผู้อำนวยการกลุ่ม',
                           string $evActor = 'เจ้าหน้าที่ผู้รับผิดชอบ'): array {
    $grp  = groupForCase($db, $caseId);
    $year = (int)date('Y') + 543;
    // ออกเลขรับแบบกันชนกัน (ลองซ้ำถ้า unique ชน)
    $recvNo = null; $seq = 0;
    for ($try = 0; $try < 5; $try++) {
        $test   = is_test_case_id($caseId);
        $seq    = nextGroupSeq($db, (int)$grp['id'], $year, $test);
        $recvNo = fmtRecvNo($grp['recv_prefix'], $year, $seq, $test);
        try {
            if ($test) {
                $db->prepare("INSERT INTO group_receipts (group_id, year, seq, recv_no, case_id, note, created_by, is_test)
                              VALUES (?,?,?,?,?,?,?,1)")
                   ->execute([(int)$grp['id'], $year, $seq, $recvNo, $caseId, $note, $userId]);
            } else {
                $db->prepare("INSERT INTO group_receipts (group_id, year, seq, recv_no, case_id, note, created_by)
                              VALUES (?,?,?,?,?,?,?)")
                   ->execute([(int)$grp['id'], $year, $seq, $recvNo, $caseId, $note, $userId]);
            }
            break;
        } catch (PDOException $e) {
            if ($try === 4) err('ออกเลขรับไม่สำเร็จ: ' . $e->getMessage());
            $recvNo = null; // ชน — ลองใหม่
        }
    }

    // บันทึกเลขรับลง case (ถ้ามีคอลัมน์)
    $hasCol = in_array('group_recv_no', $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN), true);
    if ($hasCol) {
        $db->prepare("UPDATE cases SET group_recv_no = ? WHERE id = ?")->execute([$recvNo, $caseId]);
    }

    // event ในไทม์ไลน์
    $thYear = date('Y') + 543;
    $maxOrd = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id=?');
    $maxOrd->execute([$caseId]);
    $ord = $maxOrd->fetchColumn();
    $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order) VALUES (?,?,?,?,?,?,?,?)")
       ->execute([$caseId, $evTitle, $evActor,
           date('j') . ' ' . ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')] . ' ' . $thYear,
           "เลขรับ {$recvNo} — เสนอ ผอ.{$grp['name']}" . ($note ? " · {$note}" : ''),
           'done', 'flag', $ord]);

    // แจ้งเตือนหัวหน้ากลุ่ม
    if (!empty($grp['leader_id'])) {
        $cStmt = $db->prepare('SELECT subject FROM cases WHERE id = ?');
        $cStmt->execute([$caseId]);
        $subj = mb_substr($cStmt->fetchColumn() ?: $caseId, 0, 60);
        $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
           ->execute([(int)$grp['leader_id'], $caseId, 'assigned',
               "📋 เกษียนsubjectถึงท่าน: {$subj}",
               "สำนวน {$caseId} เลขรับ {$recvNo} รอการพิจารณามอบหมาย"]);
    }

    // เกษียนsubject = เสร็จขั้น "เสนอหัวหน้ากลุ่ม" อัตโนมัติ แล้วเริ่มขั้น "มอบหมายผู้ดำเนินการ" (ตามสายของsubject)
    completeSlaStep($db, $caseId, slaKeyForCase($db, $caseId, 'propose_group'));
    startSlaStep($db, $caseId, slaKeyForCase($db, $caseId, 'assign'));

    return ['recv_no' => $recvNo, 'seq' => $seq, 'group' => $grp];
}

/**
 * แยกsubjectให้กลุ่มร่วมดำเนินการ — สร้าง "subjectย่อย" ของกลุ่มนั้น (cases.parent_case_id = subjectหลัก)
 * ผอ.กลุ่มร่วมมอบหมายนิติกรในกลุ่มของตนได้อิสระเหมือนเป็นคนละsubject และรายงานตรงถึง ผอ.สำนัก
 * - เลขsubjectย่อย = <เลขsubjectหลัก>-2, -3, …  · สำเนาข้อมูลsubject ไฟล์แนบ และประวัติที่เสร็จแล้ว
 * - ออกเลขรับภายในกลุ่มร่วม + แจ้ง ผอ.กลุ่มร่วม (issueGroupReceipt)
 * @return string|null เลขsubjectย่อย (null = มีอยู่แล้ว / ระบบยังไม่รองรับ)
 */
function spawnCoGroupCase(PDO $db, string $parentId, string $group, ?string $note, int $userId,
                          string $actor = 'Director of the Legal Affairs Office'): ?string {
    $cols = $db->query("SHOW COLUMNS FROM cases")->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('parent_case_id', $cols, true) || !in_array('assigned_group', $cols, true)) return null;

    $ex = $db->prepare("SELECT id FROM cases WHERE parent_case_id = ? AND assigned_group = ? LIMIT 1");
    $ex->execute([$parentId, $group]);
    if ($ex->fetchColumn()) return null;

    $ps = $db->prepare("SELECT * FROM cases WHERE id = ?");
    $ps->execute([$parentId]);
    $p = $ps->fetch();
    if (!$p) return null;

    $gq = $db->prepare("SELECT g.leader_id, u.officer_id FROM `groups` g LEFT JOIN users u ON u.id = g.leader_id WHERE g.name = ? LIMIT 1");
    $gq->execute([$group]);
    $g = $gq->fetch();
    if (!$g) return null;

    // เลขsubjectย่อย
    $n = 2;
    $chk = $db->prepare("SELECT 1 FROM cases WHERE id = ?");
    do { $newId = $parentId . '-' . $n++; $chk->execute([$newId]); } while ($chk->fetchColumn() && $n < 100);

    $token = null;
    if (in_array('track_token', $cols, true)) {
        $tk = $db->prepare("SELECT 1 FROM cases WHERE track_token = ?");
        do { $token = strtoupper(bin2hex(random_bytes(5))); $tk->execute([$token]); } while ($tk->fetchColumn());
    }

    $copy = array_values(array_intersect(
        ['subject','track','cat','channel','cls','priority','anon','complainant','contact','agency','detail','sla',
         'received_date','due_date','reg_number','orig_doc_no','created_by'],
        $cols
    ));
    $insCols = array_merge(['id'], $copy, ['status', 'progress', 'assignee_id', 'assigned_group', 'parent_case_id']);
    $insVals = [$newId];
    foreach ($copy as $c) $insVals[] = $p[$c];
    $insVals = array_merge($insVals, ['assigned', (int)$p['progress'], $g['officer_id'] ?: null, $group, $parentId]);
    if ($token !== null) { $insCols[] = 'track_token'; $insVals[] = $token; }
    $db->prepare("INSERT INTO cases (" . implode(',', $insCols) . ") VALUES (" .
        implode(',', array_fill(0, count($insVals), '?')) . ")")->execute($insVals);

    // ไฟล์แนบ — คัดลอกไฟล์จริง (ลบในsubjectหนึ่งจะไม่กระทบอีกsubject)
    $dir = __DIR__ . '/../uploads/';
    $fq = $db->prepare("SELECT filename, stored_name, size_label, cls FROM case_files WHERE case_id = ?");
    $fq->execute([$parentId]);
    $fi = $db->prepare("INSERT INTO case_files (case_id, filename, stored_name, size_label, cls) VALUES (?,?,?,?,?)");
    foreach ($fq->fetchAll() as $f) {
        $sn = $f['stored_name'];
        if ($sn && is_file($dir . $sn)) {
            $ext = pathinfo($sn, PATHINFO_EXTENSION);
            $new = bin2hex(random_bytes(16)) . ($ext ? '.' . $ext : '');
            if (@copy($dir . $sn, $dir . $new)) $sn = $new;
        }
        $fi->execute([$newId, $f['filename'], $sn, $f['size_label'], $f['cls']]);
    }

    // ประวัติที่เสร็จแล้วของsubjectหลัก (รับsubject ฯลฯ)
    $evCols = array_values(array_diff($db->query("SHOW COLUMNS FROM case_events")->fetchAll(PDO::FETCH_COLUMN), ['id', 'case_id']));
    $sel = implode(',', array_map(fn($c) => "`$c`", $evCols));
    $db->prepare("INSERT INTO case_events (case_id, $sel) SELECT ?, $sel FROM case_events WHERE case_id = ? AND ev_status = 'done' ORDER BY sort_order, id")
       ->execute([$newId, $parentId]);

    $thM = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')];
    $moment = date('j') . ' ' . $thM . ' ' . (date('Y') + 543);
    $addEv = function (string $cid, string $title, string $detail, string $icon) use ($db, $actor, $moment) {
        $mo = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id=?');
        $mo->execute([$cid]);
        $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order) VALUES (?,?,?,?,?,?,?,?)")
           ->execute([$cid, $title, $actor, $moment, $detail, 'done', $icon, $mo->fetchColumn()]);
    };
    $addEv($newId, 'แยกเป็นsubjectของกลุ่มร่วมดำเนินการ',
        "จากsubjectหลัก {$parentId} (กลุ่มหลัก: " . ($p['assigned_group'] ?: '-') . ") — {$group} ดำเนินการแยกเป็นอิสระ และรายงานตรงถึง ผอ.สำนัก", 'users');

    try { startSlaStep($db, $newId, slaKeyForCase($db, $newId, 'propose_group')); } catch (Throwable) {}
    $r = issueGroupReceipt($db, $newId, $note, $userId, 'ส่งsubjectถึงผู้อำนวยการกลุ่ม (กลุ่มร่วมดำเนินการ)', $actor);

    $addEv($parentId, 'แยกsubjectให้กลุ่มร่วมดำเนินการ', "{$group} → subject {$newId} (เลขรับ {$r['recv_no']})", 'users');
    return $newId;
}
