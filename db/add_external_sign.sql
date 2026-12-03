-- ส่งรายงานให้หน่วยงานภายนอก + บันทึกการลงนาม (เลขาธิการ กอศ. หรือผู้ทำหน้าที่แทน)
ALTER TABLE cases
  ADD COLUMN IF NOT EXISTS ext_agency VARCHAR(400) DEFAULT NULL AFTER parent_case_id,
  ADD COLUMN IF NOT EXISTS ext_sent_at DATETIME DEFAULT NULL AFTER ext_agency,
  ADD COLUMN IF NOT EXISTS ext_dispatched_at DATETIME DEFAULT NULL AFTER ext_sent_at,
  ADD COLUMN IF NOT EXISTS sign_name VARCHAR(200) DEFAULT NULL AFTER ext_dispatched_at,
  ADD COLUMN IF NOT EXISTS sign_position VARCHAR(200) DEFAULT NULL AFTER sign_name,
  ADD COLUMN IF NOT EXISTS sign_date DATE DEFAULT NULL AFTER sign_position;
