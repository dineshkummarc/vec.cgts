-- subjectย่อยของกลุ่มร่วมดำเนินการ (มอบหลายกลุ่ม → แต่ละกลุ่มดำเนินการแยกเป็นอิสระ)
ALTER TABLE cases ADD COLUMN IF NOT EXISTS parent_case_id VARCHAR(20) DEFAULT NULL AFTER origin_case_id;
