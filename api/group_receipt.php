<?php
/* ============================================================
   api/group_receipt.php — เลขรับภายในกลุ่ม (เกษียนถึงหัวหน้ากลุ่ม)
   GET  ?case_id=&action=preview — ดูเลขรับที่subjectจะได้รับ + ข้อมูลกลุ่ม
   POST  {case_id, note}         — ออกเลขรับ + บันทึกการเกษียน
   ============================================================ */
require_once __DIR__ . '/_common.php';
require_once __DIR__ . '/_group_receipt_lib.php';

$auth   = require_auth();
$db     = getDB();
$method = $_SERVER['REQUEST_METHOD'];

/* ── GET preview ── */
if ($method === 'GET' && ($_GET['action'] ?? '') === 'preview') {
    $caseId = trim($_GET['case_id'] ?? '');
    if (!$caseId) err('ต้องระบุ case_id');
    $grp  = groupForCase($db, $caseId);
    $year = (int)date('Y') + 543;
    $test = is_test_case_id($caseId);
    $seq  = nextGroupSeq($db, (int)$grp['id'], $year, $test);
    json_out([
        'group_id'    => (int)$grp['id'],
        'group_name'  => $grp['name'],
        'leader_name' => $grp['leader_name'],
        'prefix'      => $grp['recv_prefix'],
        'year'        => $year,
        'next_seq'    => $seq,
        'recv_no'     => fmtRecvNo($grp['recv_prefix'], $year, $seq, $test),
        'has_prefix'  => !empty($grp['recv_prefix']),
    ]);
}

/* ── POST issue ── */
if ($method === 'POST') {
    $b      = json_decode(file_get_contents('php://input'), true) ?? [];
    $caseId = trim($b['case_id'] ?? '');
    $note   = trim($b['note'] ?? '') ?: null;
    if (!$caseId) err('ต้องระบุ case_id');

    $r = issueGroupReceipt($db, $caseId, $note, (int)$auth['id']);
    $recvNo = $r['recv_no']; $seq = $r['seq']; $grp = $r['group'];

    audit('group_receipt_issue', $caseId, "recv_no={$recvNo} group={$grp['id']}");
    json_out(['ok' => true, 'recv_no' => $recvNo, 'seq' => $seq, 'group_name' => $grp['name']]);
}

err('Method not allowed', 405);
