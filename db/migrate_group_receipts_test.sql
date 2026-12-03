-- migration: แยกลำดับเลขรับภายในกลุ่มของสำนวนทดสอบ (group_receipts.is_test) — รันซ้ำได้
--   คอลัมน์ is_test เพิ่มจาก schema.sql อัตโนมัติ · ที่นี่เปลี่ยน unique key ให้รวม is_test
ALTER TABLE group_receipts DROP INDEX IF EXISTS uq_group_year_seq;
ALTER TABLE group_receipts ADD UNIQUE INDEX IF NOT EXISTS uq_group_year_test_seq (group_id, year, is_test, seq);
