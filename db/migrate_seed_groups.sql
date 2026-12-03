-- สร้างกลุ่ม (ตาราง groups) จากชื่อกลุ่มที่มีอยู่แล้วในรายการอ้างอิง / ผู้ใช้ / บุคลากร
-- และเติมสมาชิก (group_members) ตาม users.group_name
-- ทำครั้งเดียว (ธง app_settings.groups_seeded) — กลุ่มที่ Admin ลบภายหลังจะไม่ถูกสร้างกลับมา
SET NAMES utf8mb4;

INSERT IGNORE INTO `groups` (name)
  SELECT n FROM (
    SELECT TRIM(name) AS n FROM lookup_items WHERE category = 'group_name' AND active = 1
    UNION SELECT TRIM(group_name) FROM users    WHERE group_name IS NOT NULL
    UNION SELECT TRIM(group_name) FROM officers WHERE group_name IS NOT NULL
  ) src
  WHERE n <> '' AND NOT EXISTS (SELECT 1 FROM app_settings WHERE `key` = 'groups_seeded');

INSERT IGNORE INTO group_members (group_id, user_id)
  SELECT g.id, u.id FROM users u JOIN `groups` g ON g.name = TRIM(u.group_name)
  WHERE NOT EXISTS (SELECT 1 FROM app_settings WHERE `key` = 'groups_seeded');

INSERT IGNORE INTO group_members (group_id, user_id)
  SELECT g.id, u.id FROM users u JOIN officers o ON o.id = u.officer_id JOIN `groups` g ON g.name = TRIM(o.group_name)
  WHERE (u.group_name IS NULL OR u.group_name = '')
    AND NOT EXISTS (SELECT 1 FROM app_settings WHERE `key` = 'groups_seeded');

INSERT IGNORE INTO app_settings (`key`, `value`) VALUES ('groups_seeded', '1');
