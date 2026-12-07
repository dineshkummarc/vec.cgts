<?php
/* ============================================================
   api/_sign.php — ฟังก์ชันร่วมของการลงนามไฟล์ (ฟีเจอร์ทดลอง)
   ใช้โดย api/file_sign.php และ api/sign_requests.php (ต้อง require _common.php ก่อน)
   ============================================================ */

/** ตาราง/คอลัมน์ของระยะ 2 (คำขอลงนาม + รหัสตรวจสอบ) migrate แล้วหรือยัง */
function sign_phase2_ready(PDO $db): bool {
    static $ok = null;
    if ($ok === null) {
        try {
            $cols = $db->query("SHOW COLUMNS FROM case_files")->fetchAll(PDO::FETCH_COLUMN);
            $db->query("SELECT 1 FROM sign_request_steps LIMIT 0");
            $ok = in_array('verify_code', $cols, true);
        } catch (Throwable) { $ok = false; }
    }
    return $ok;
}

/** นิติกร/เจ้าหน้าที่ (officer, secretary) เข้าถึงได้เฉพาะsubjectที่ตนเป็นผู้รับผิดชอบหรือนิติกร — บทบาทอื่นเห็นทุกsubject */
function sign_can_access_case(PDO $db, array $auth, string $caseId): bool {
    if (!in_array($auth['role'] ?? '', ['officer', 'secretary'], true)) return true;
    $o = $db->prepare("SELECT officer_id FROM users WHERE id = ?");
    $o->execute([(int)$auth['id']]);
    $mine = (string)($o->fetchColumn() ?: '');
    if ($mine === '') return false;
    $c = $db->prepare("SELECT assignee_id FROM cases WHERE id = ?");
    $c->execute([$caseId]);
    $ids = [(string)($c->fetchColumn() ?: '')];
    try { $l = $db->prepare("SELECT lawyer_id FROM cases WHERE id = ?"); $l->execute([$caseId]); $ids[] = (string)($l->fetchColumn() ?: ''); } catch (Throwable) {}
    return in_array($mine, $ids, true);
}

/** เพิ่มเหตุการณ์ในไทม์ไลน์ของsubject (ไม่ให้ความผิดพลาดตรงนี้ทำให้งานหลักล้ม) */
function sign_timeline(PDO $db, string $caseId, string $title, string $actor, string $detail, string $icon = 'stamp'): void {
    $thM = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][(int)date('n')];
    try {
        $ord = $db->prepare('SELECT COALESCE(MAX(sort_order),0)+1 FROM case_events WHERE case_id = ?');
        $ord->execute([$caseId]);
        $db->prepare("INSERT INTO case_events (case_id, title, actor, moment, detail, ev_status, icon, sort_order, started_at)
                      VALUES (?, ?, ?, ?, ?, 'done', ?, ?, NOW())")
           ->execute([$caseId, $title, $actor, date('j') . " {$thM} " . (date('Y') + 543), $detail, $icon, $ord->fetchColumn()]);
    } catch (Throwable) {}
}

function sign_user_name(PDO $db, int $uid): string {
    $q = $db->prepare("SELECT display_name FROM users WHERE id = ?");
    $q->execute([$uid]);
    return (string)($q->fetchColumn() ?: '-');
}

/** กล่องลงนามที่มีอยู่แล้วในไฟล์ (ไล่ย้อน source_file_id จนถึงต้นฉบับ) → [{page, box:[x,y,w,h]}] เรียงจากเก่า→ใหม่ */
function sign_prior_stamps(PDO $db, int $fileId): array {
    $out = [];
    $q = $db->prepare("SELECT kind, source_file_id, stamp_meta FROM case_files WHERE id = ?");
    for ($i = 0, $id = $fileId; $id && $i < 30; $i++) {
        $q->execute([$id]);
        $r = $q->fetch();
        if (!$r || ($r['kind'] ?? '') !== 'signed') break;
        $m = json_decode((string)$r['stamp_meta'], true);
        if (is_array($m) && is_array($m['box'] ?? null) && count($m['box']) >= 4) $out[] = ['page' => $m['page'] ?? null, 'box' => array_map('floatval', $m['box'])];
        $id = (int)$r['source_file_id'];
    }
    return array_reverse($out);
}

/**
 * บันทึกว่าผู้ลงนามในขั้น $step ลงนามแล้ว (ฉบับใหม่ = $newFileId) แล้วส่งto คนถัดไป
 * ครบทุกคน → คำขอเสร็จสิ้น แจ้งผู้ขอ
 */
function sign_request_advance(PDO $db, array $step, int $newFileId, string $signerName): void {
    $db->prepare("UPDATE sign_request_steps SET status = 'signed', signed_file_id = ?, acted_at = NOW() WHERE id = ?")
       ->execute([$newFileId, $step['id']]);
    $db->prepare("UPDATE sign_requests SET current_file_id = ? WHERE id = ?")->execute([$newFileId, $step['request_id']]);

    $rq = $db->prepare("SELECT r.*, f.filename FROM sign_requests r LEFT JOIN case_files f ON f.id = r.root_file_id WHERE r.id = ?");
    $rq->execute([$step['request_id']]);
    $req = $rq->fetch();
    if (!$req) return;

    $nx = $db->prepare("SELECT id, user_id FROM sign_request_steps WHERE request_id = ? AND status = 'waiting' ORDER BY step_no LIMIT 1");
    $nx->execute([$step['request_id']]);
    $next = $nx->fetch();
    if ($next) {
        $db->prepare("UPDATE sign_request_steps SET status = 'pending' WHERE id = ?")->execute([$next['id']]);
        notify_user($db, (int)$next['user_id'], $req['case_id'], 'sign_request', 'ขอให้ลงนามเอกสาร',
            "{$req['filename']} — {$signerName} ลงนามแล้ว ถึงลำดับของท่าน");
        return;
    }
    $db->prepare("UPDATE sign_requests SET status = 'done', finished_at = NOW() WHERE id = ?")->execute([$step['request_id']]);
    notify_user($db, (int)$req['created_by'], $req['case_id'], 'sign_done', 'ลงนามเอกสารครบทุกคนแล้ว', (string)$req['filename']);
    sign_timeline($db, $req['case_id'], 'ลงนามเอกสารครบทุกคน', $signerName, "ไฟล์: {$req['filename']}", 'checkCircle');
}
