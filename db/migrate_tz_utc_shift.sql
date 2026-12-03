-- แก้เวลาที่บันทึกเป็น UTC ก่อนตั้ง time zone ของ DB เป็น +07:00 (commit 2ec41b8, 3 ธ.ค. 2569)
-- คอลัมน์ DATETIME ที่เขียนด้วย NOW()/DEFAULT ตอนเซิร์ฟเวอร์ DB เป็น UTC จะช้าไป 7 ชั่วโมง
-- แต่บางแถวเขียนด้วยเวลาของ PHP (ถูกอยู่แล้ว) → แก้เฉพาะแถวที่ audit_log (TIMESTAMP — อ่านถูกเสมอ)
-- ยืนยันว่าการกระทำเกิดตอน V+7 ชม. (±2 นาที) และไม่มีการกระทำใดตอน V (±2 นาที)
-- รันครั้งเดียว (ธง app_settings.tz_utc_shift_done) และรันซ้ำก็ไม่เลื่อนซ้ำ
SET time_zone = '+07:00';

UPDATE case_events e SET e.started_at = e.started_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND e.started_at IS NOT NULL AND e.case_id IS NOT NULL
  AND e.started_at < '2026-12-03 15:00:00'
  AND e.started_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = e.case_id
              AND x.created_at BETWEEN e.started_at + INTERVAL 418 MINUTE AND e.started_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = e.case_id
              AND y.created_at BETWEEN e.started_at - INTERVAL 2 MINUTE AND e.started_at + INTERVAL 2 MINUTE);

UPDATE case_events e SET e.completed_at = e.completed_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND e.completed_at IS NOT NULL AND e.case_id IS NOT NULL
  AND e.completed_at < '2026-12-03 15:00:00'
  AND e.completed_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = e.case_id
              AND x.created_at BETWEEN e.completed_at + INTERVAL 418 MINUTE AND e.completed_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = e.case_id
              AND y.created_at BETWEEN e.completed_at - INTERVAL 2 MINUTE AND e.completed_at + INTERVAL 2 MINUTE);

UPDATE cases c SET c.lawyer_note_at = c.lawyer_note_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND c.lawyer_note_at IS NOT NULL AND c.id IS NOT NULL
  AND c.lawyer_note_at < '2026-12-03 15:00:00'
  AND c.lawyer_note_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = c.id
              AND x.created_at BETWEEN c.lawyer_note_at + INTERVAL 418 MINUTE AND c.lawyer_note_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = c.id
              AND y.created_at BETWEEN c.lawyer_note_at - INTERVAL 2 MINUTE AND c.lawyer_note_at + INTERVAL 2 MINUTE);

UPDATE cases c SET c.lawyer_sent_at = c.lawyer_sent_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND c.lawyer_sent_at IS NOT NULL AND c.id IS NOT NULL
  AND c.lawyer_sent_at < '2026-12-03 15:00:00'
  AND c.lawyer_sent_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = c.id
              AND x.created_at BETWEEN c.lawyer_sent_at + INTERVAL 418 MINUTE AND c.lawyer_sent_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = c.id
              AND y.created_at BETWEEN c.lawyer_sent_at - INTERVAL 2 MINUTE AND c.lawyer_sent_at + INTERVAL 2 MINUTE);

UPDATE cases c SET c.report_sent_at = c.report_sent_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND c.report_sent_at IS NOT NULL AND c.id IS NOT NULL
  AND c.report_sent_at < '2026-12-03 15:00:00'
  AND c.report_sent_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = c.id
              AND x.created_at BETWEEN c.report_sent_at + INTERVAL 418 MINUTE AND c.report_sent_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = c.id
              AND y.created_at BETWEEN c.report_sent_at - INTERVAL 2 MINUTE AND c.report_sent_at + INTERVAL 2 MINUTE);

UPDATE notifications n SET n.created_at = n.created_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND n.created_at IS NOT NULL AND n.case_id IS NOT NULL
  AND n.created_at < '2026-12-03 15:00:00'
  AND n.created_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = n.case_id
              AND x.created_at BETWEEN n.created_at + INTERVAL 418 MINUTE AND n.created_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = n.case_id
              AND y.created_at BETWEEN n.created_at - INTERVAL 2 MINUTE AND n.created_at + INTERVAL 2 MINUTE);

UPDATE notifications n SET n.read_at = n.read_at + INTERVAL 7 HOUR
WHERE NOT EXISTS (SELECT 1 FROM app_settings s WHERE s.`key` = 'tz_utc_shift_done')
  AND n.read_at IS NOT NULL AND n.case_id IS NOT NULL
  AND n.read_at < '2026-12-03 15:00:00'
  AND n.read_at + INTERVAL 7 HOUR <= NOW()
  AND EXISTS (SELECT 1 FROM audit_log x WHERE x.target_id = n.case_id
              AND x.created_at BETWEEN n.read_at + INTERVAL 418 MINUTE AND n.read_at + INTERVAL 422 MINUTE)
  AND NOT EXISTS (SELECT 1 FROM audit_log y WHERE y.target_id = n.case_id
              AND y.created_at BETWEEN n.read_at - INTERVAL 2 MINUTE AND n.read_at + INTERVAL 2 MINUTE);

INSERT IGNORE INTO app_settings (`key`, `value`) VALUES ('tz_utc_shift_done', '2026-12-03');
