-- เปลี่ยนชื่อหน่วยงานเป็น "สำนักนิติการ" ในข้อมูลที่ติดตั้งไปแล้ว
-- รองรับชื่อเดิมทั้ง "สำนักอำนวยการ" และ "สำนักนิติกร" — รันซ้ำได้
-- หลังจากนี้ Admin เปลี่ยนชื่อหน่วยงานได้เองที่เมนู "ตั้งค่าระบบ" (app_settings.office_name)
SET NAMES utf8mb4;

UPDATE role_labels SET label        = REPLACE(REPLACE(label,        'สำนักอำนวยการ', 'สำนักนิติการ'), 'สำนักนิติกร', 'สำนักนิติการ') WHERE label        LIKE '%สำนักอำนวยการ%' OR label        LIKE '%สำนักนิติกร%';
UPDATE users       SET display_name = REPLACE(REPLACE(display_name, 'สำนักอำนวยการ', 'สำนักนิติการ'), 'สำนักนิติกร', 'สำนักนิติการ') WHERE display_name LIKE '%สำนักอำนวยการ%' OR display_name LIKE '%สำนักนิติกร%';
UPDATE sla_steps   SET note         = REPLACE(REPLACE(note,         'สำนักอำนวยการ', 'สำนักนิติการ'), 'สำนักนิติกร', 'สำนักนิติการ') WHERE note         LIKE '%สำนักอำนวยการ%' OR note         LIKE '%สำนักนิติกร%';
UPDATE sla_steps   SET label        = REPLACE(REPLACE(label,        'สำนักอำนวยการ', 'สำนักนิติการ'), 'สำนักนิติกร', 'สำนักนิติการ') WHERE label        LIKE '%สำนักอำนวยการ%' OR label        LIKE '%สำนักนิติกร%';

INSERT INTO app_settings (`key`, `value`) VALUES ('office_name', 'สำนักนิติการ')
  ON DUPLICATE KEY UPDATE `value` = IF(`value` IN ('สำนักอำนวยการ', 'สำนักนิติกร') OR `value` IS NULL OR `value` = '', 'สำนักนิติการ', `value`);
