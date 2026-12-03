-- เปลี่ยนชื่อหน่วยงาน "สำนักอำนวยการ" → "สำนักนิติกร" ในข้อมูลที่ติดตั้งไปแล้ว
-- รันซ้ำได้ (ไม่มีผลถ้าเปลี่ยนไปแล้ว)
SET NAMES utf8mb4;

UPDATE role_labels SET label        = REPLACE(label,        'สำนักอำนวยการ', 'สำนักนิติกร') WHERE label        LIKE '%สำนักอำนวยการ%';
UPDATE users       SET display_name = REPLACE(display_name, 'สำนักอำนวยการ', 'สำนักนิติกร') WHERE display_name LIKE '%สำนักอำนวยการ%';
UPDATE sla_steps   SET note         = REPLACE(note,         'สำนักอำนวยการ', 'สำนักนิติกร') WHERE note         LIKE '%สำนักอำนวยการ%';
UPDATE sla_steps   SET label        = REPLACE(label,        'สำนักอำนวยการ', 'สำนักนิติกร') WHERE label        LIKE '%สำนักอำนวยการ%';
