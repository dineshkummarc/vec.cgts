-- migration: เพิ่มบทบาท ผอ.กลุ่ม อีก 2 บทบาท (ระดับเดียวกับ dir_legal ต่างกันที่กลุ่มงาน)
--   dir_legal2 = ผอ.กลุ่มงานนิติกรรมสัญญาและคดี · dir_legal3 = ผอ.กลุ่มงานวินัย อุทธรณ์ ร้องทุกข์
--   (ชื่อแสดงแก้ได้ที่เมนู "ชื่อบทบาท" — กลุ่มที่ดูแลกำหนดจาก "หัวหน้ากลุ่ม" ในเมนูจัดการกลุ่ม)
ALTER TABLE users
  MODIFY role ENUM('officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin') DEFAULT NULL;
INSERT IGNORE INTO role_labels (role, label) VALUES
  ('dir_legal2', 'ผอ.กลุ่มนิติกรรมสัญญาและคดี'),
  ('dir_legal3', 'ผอ.กลุ่มวินัย อุทธรณ์ ร้องทุกข์');
