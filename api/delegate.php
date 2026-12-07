<?php
/**
 * api/delegate.php — หัวหน้าธุรการมอบหมายผู้ช่วย/ผู้ทำหน้าที่แทน (1 คน)
 *
 *   GET                       → { can_delegate, delegate:{id,display_name,...}|null, users:[...] }
 *   POST {user_id|null}       → ตั้ง / ยกเลิกผู้ทำหน้าที่แทน
 *
 * ผู้ได้รับมอบหมายจะมีบทบาท "หัวหน้าธุรการ" เพิ่มในตัวสลับบทบาท (เกษียนหนังสือ, เสนอมอบหมาย, เก็บsubject ฯลฯ)
 * เฉพาะผู้ที่มีบทบาทหัวหน้าธุรการของตนเองเท่านั้นที่มอบหมายได้ — ผู้ทำหน้าที่แทนมอบto ไม่ได้
 */
require_once __DIR__ . '/_common.php';

$actor  = require_auth();
$db     = getDB();
$me     = (int)$actor['id'];
$method = $_SERVER['REQUEST_METHOD'];

if (!hs_can_delegate($db, $me)) err('เฉพาะหัวหน้าธุรการเท่านั้นที่มอบหมายผู้ทำหน้าที่แทนได้', 403);

function delegate_current(PDO $db, int $me): ?array
{
    $s = $db->prepare("SELECT d.id, d.display_name, d.role, d.group_name
                         FROM users u JOIN users d ON d.id = u.delegate_user_id AND d.active = 1
                        WHERE u.id = ?");
    $s->execute([$me]);
    $d = $s->fetch();
    if (!$d) return null;
    $d['id'] = (int)$d['id'];
    return $d;
}

if ($method === 'GET') {
    $users = $db->prepare("SELECT id, display_name, role, group_name FROM users
                            WHERE active = 1 AND id <> ? ORDER BY display_name");
    $users->execute([$me]);
    $list = array_map(function ($r) { $r['id'] = (int)$r['id']; return $r; }, $users->fetchAll());
    json_out(['can_delegate' => true, 'delegate' => delegate_current($db, $me), 'users' => $list]);
}

if ($method === 'POST') {
    if (!empty($_SESSION['impersonator_id'])) err('ไม่สามารถมอบหมายผู้ทำหน้าที่แทนระหว่างสวมสิทธิ์', 403);
    $b   = json_decode(file_get_contents('php://input'), true) ?? [];
    $uid = isset($b['user_id']) && $b['user_id'] !== '' && $b['user_id'] !== null ? (int)$b['user_id'] : null;
    if ($uid === $me) err('ไม่สามารถมอบหมายให้ตัวเอง');

    $old = delegate_current($db, $me);
    $name = '';
    if ($uid !== null) {
        $s = $db->prepare('SELECT display_name FROM users WHERE id = ? AND active = 1');
        $s->execute([$uid]);
        $name = $s->fetchColumn();
        if ($name === false) err('ไม่พบผู้ใช้', 404);
    }
    $db->prepare('UPDATE users SET delegate_user_id = ? WHERE id = ?')->execute([$uid, $me]);

    $meName = $db->prepare('SELECT display_name FROM users WHERE id = ?');
    $meName->execute([$me]);
    $meName = (string)$meName->fetchColumn();
    $notify = function (int $to, string $title, string $body) use ($db) {
        try {
            $db->prepare("INSERT INTO notifications (user_id, case_id, notif_type, title, body) VALUES (?,?,?,?,?)")
               ->execute([$to, '', 'delegate', $title, $body]);
        } catch (Throwable) {}
    };
    if ($old && $old['id'] !== $uid) {
        $notify($old['id'], 'ยกเลิกการทำหน้าที่แทนหัวหน้าธุรการ', "{$meName} ยกเลิกการมอบหมายให้ท่านทำหน้าที่แทนหัวหน้าธุรการแล้ว");
    }
    if ($uid !== null && (!$old || $old['id'] !== $uid)) {
        $notify($uid, '👤 ได้รับมอบหมายให้ทำหน้าที่แทนหัวหน้าธุรการ',
            "{$meName} มอบหมายให้ท่านช่วย/ทำหน้าที่แทนหัวหน้าธุรการ — สลับบทบาทเป็น \"หัวหน้าธุรการ\" ได้ที่เมนูผู้ใช้");
    }
    audit('delegate_head_secretary', $uid ? (string)$uid : null, $uid ? "มอบหมาย {$name} ทำหน้าที่แทน" : 'ยกเลิกผู้ทำหน้าที่แทน');
    json_out(['ok' => true, 'delegate' => delegate_current($db, $me)]);
}

err('Method not allowed', 405);
