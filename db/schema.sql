-- Legal Affairs Management System Vocational Education Commission
-- MariaDB 10+ / MySQL 8+
-- UTF-8MB4

CREATE DATABASE IF NOT EXISTS vec_cgts
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE vec_cgts;

-- ----------------------------------------------------------------
-- officers: นิติกรและผู้รับผิดชอบสำนวน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS officers (
  id         VARCHAR(10)  NOT NULL,
  name       VARCHAR(200) NOT NULL,
  job_title  VARCHAR(100) DEFAULT NULL,
  duty       VARCHAR(200) DEFAULT NULL,
  group_name VARCHAR(200) DEFAULT NULL,
  init       VARCHAR(10)  DEFAULT NULL,
  active     TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- users: บัญชีผู้ใช้งานระบบ (เจ้าหน้าที่ + ผู้บริหาร)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INT          NOT NULL AUTO_INCREMENT,
  username      VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name  VARCHAR(200) NOT NULL,
  email         VARCHAR(200) DEFAULT NULL,
  role             ENUM('officer','clerk','head_secretary','dir_legal','dir_legal2','dir_legal3','dir_admin','secretary','deputy_secretary','admin') DEFAULT NULL,
  init             VARCHAR(10)  DEFAULT NULL,
  job_title        VARCHAR(200) DEFAULT NULL,
  group_name       VARCHAR(200) DEFAULT NULL,
  officer_id       VARCHAR(10)  DEFAULT NULL,
  active           TINYINT(1)   NOT NULL DEFAULT 1,
  can_manage_users TINYINT(1)   NOT NULL DEFAULT 0,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,  -- 1 = ต้องเปลี่ยนpasswordเมื่อเข้าใช้ครั้งแรก
  totp_secret      VARCHAR(64)  DEFAULT NULL,         -- 2FA (TOTP) secret แบบ base32
  totp_enabled     TINYINT(1)   NOT NULL DEFAULT 0,
  totp_recovery    TEXT         DEFAULT NULL,         -- JSON array ของ bcrypt hash รหัสสำรอง
  totp_last_step   BIGINT       DEFAULT NULL,         -- time-step ล่าสุดที่ใช้ (กันใช้รหัสซ้ำ)
  max_sessions     TINYINT      DEFAULT NULL,         -- จำนวนอุปกรณ์สูงสุดที่ผู้ใช้ตั้งเอง (NULL = ตามค่าระบบ)
  delegate_user_id INT          DEFAULT NULL,         -- หัวหน้าธุรการ: ผู้ช่วย/ผู้ทำหน้าที่แทน (1 คน)
  extra_roles      VARCHAR(200) DEFAULT NULL,         -- บทบาทเพิ่มเติม (คั่นด้วย ,) — ผู้ที่มีหลายบทบาท
  avatar_path   VARCHAR(255) DEFAULT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_username (username),
  CONSTRAINT fk_user_officer FOREIGN KEY (officer_id) REFERENCES officers (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- lookup_items: รายการอ้างอิง (กลุ่มงาน / ตำแหน่ง) สำหรับ dropdown
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lookup_items (
  id           INT          NOT NULL AUTO_INCREMENT,
  category     VARCHAR(50)  NOT NULL,  -- 'group_name' | 'job_title' | 'channel_type' | 'channel_item'
  sub_category VARCHAR(100) DEFAULT NULL,
  name         VARCHAR(200) NOT NULL,
  sort_order   SMALLINT     NOT NULL DEFAULT 0,
  active       TINYINT(1)   NOT NULL DEFAULT 1,
  created_by   INT          DEFAULT NULL,           -- ผู้เพิ่มรายการ (แก้/ลบรายการของตัวเองได้)
  PRIMARY KEY (id),
  KEY idx_lookup_cat (category, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- role_labels: ชื่อแสดงสำหรับบทบาท (ปรับแต่งได้)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS role_labels (
  role  VARCHAR(50)  NOT NULL,
  label VARCHAR(200) NOT NULL,
  PRIMARY KEY (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- cases: สำนวน/subjectร้องเรียน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cases (
  id            VARCHAR(20)  NOT NULL,
  track_token   CHAR(10)     DEFAULT NULL UNIQUE,
  reg_number    VARCHAR(50)  DEFAULT '—',
  orig_doc_no   VARCHAR(100) DEFAULT NULL,   -- เลขหนังสือเดิม (เลขทะเบียนของเอกสารต้นทาง) — ช่วยสืบค้น
  sla_override  TEXT         DEFAULT NULL,   -- SLA เฉพาะsubject: JSON {step_key: วัน} (ว่าง = ใช้ค่าเริ่มต้นของระบบ)
  subject       TEXT         NOT NULL,
  track         ENUM('discipline','legal','general') DEFAULT NULL,
  cat           VARCHAR(100) DEFAULT NULL,
  channel       VARCHAR(100) DEFAULT NULL,
  cls           ENUM('public','secret','topsecret','classified') NOT NULL DEFAULT 'public',
  status        ENUM('received','screening','rejected','case','assigned','investigating','reporting','closed')
                             NOT NULL DEFAULT 'received',
  priority      VARCHAR(20)  NOT NULL DEFAULT 'ปกติ',
  anon          TINYINT(1)   NOT NULL DEFAULT 0,
  complainant   VARCHAR(200) DEFAULT NULL,
  contact       VARCHAR(200) DEFAULT NULL,
  agency        VARCHAR(200) DEFAULT NULL,
  detail        TEXT         DEFAULT NULL,
  assignee_id   VARCHAR(10)  DEFAULT NULL,
  assigned_group VARCHAR(200) DEFAULT NULL,
  co_groups     TEXT         DEFAULT NULL,   -- กลุ่มร่วมดำเนินการ (JSON array ชื่อกลุ่ม) — กลุ่มหลักคือ assigned_group
  group_recv_no VARCHAR(40)  DEFAULT NULL,
  lawyer_id     VARCHAR(10)  DEFAULT NULL,
  lawyer_note   TEXT         DEFAULT NULL,   -- ข้อสั่งการถึงนิติกรผู้ดำเนินการ
  lawyer_note_by INT         DEFAULT NULL,
  lawyer_note_at DATETIME    DEFAULT NULL,
  lawyer_sent_at DATETIME    DEFAULT NULL,   -- ส่งsubjectให้นิติกรแล้ว (ล็อก)
  report_note   TEXT         DEFAULT NULL,   -- บันทึกรายงานผลของนิติกร
  report_sent_at DATETIME    DEFAULT NULL,
  sla           ENUM('g','a','r') NOT NULL DEFAULT 'g',
  progress      TINYINT      NOT NULL DEFAULT 0,
  received_date DATE         DEFAULT NULL,
  due_date      DATE         DEFAULT NULL,
  created_by    INT          DEFAULT NULL,   -- user id ที่สร้าง (NULL = ประชาชน)
  origin_case_id VARCHAR(20) DEFAULT NULL,   -- subjectสืบเนื่องจากสำนวนเดิม
  parent_case_id VARCHAR(20) DEFAULT NULL,   -- subjectย่อยของกลุ่มร่วมดำเนินการ → subjectหลัก
  ext_agency     VARCHAR(400) DEFAULT NULL,  -- หน่วยงานภายนอกที่ส่งรายงานไป (ผอ.สำนักเลือก — "หน่วยงาน › หน่วยงานย่อย")
  ext_sent_at    DATETIME     DEFAULT NULL,  -- ผอ.สำนักสั่งส่งรายงานให้หน่วยงานภายนอก (ส่งto หัวหน้าธุรการ)
  ext_dispatched_at DATETIME  DEFAULT NULL,  -- หัวหน้าธุรการนำเอกสารส่งออกจากสำนักแล้ว (รอลงนาม)
  sign_name      VARCHAR(200) DEFAULT NULL,  -- ผู้ลงนาม (เลขาธิการ กอศ. หรือผู้ทำหน้าที่แทน)
  sign_position  VARCHAR(200) DEFAULT NULL,  -- ตำแหน่งผู้ลงนาม
  sign_date      DATE         DEFAULT NULL,  -- วันที่ลงนาม
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_case_officer  FOREIGN KEY (assignee_id) REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_case_lawyer   FOREIGN KEY (lawyer_id)   REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_case_creator  FOREIGN KEY (created_by)  REFERENCES users    (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- case_events: ไทม์ไลน์เหตุการณ์ของแต่ละสำนวน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_events (
  id           INT          NOT NULL AUTO_INCREMENT,
  case_id      VARCHAR(20)  NOT NULL,
  title        VARCHAR(300) NOT NULL,
  actor        VARCHAR(100) DEFAULT NULL,
  moment       VARCHAR(100) DEFAULT NULL,
  detail       TEXT         DEFAULT NULL,
  order_items  TEXT         DEFAULT NULL,
  ev_status    ENUM('done','active','pending') NOT NULL DEFAULT 'pending',
  icon         VARCHAR(50)  DEFAULT 'dot',
  sort_order   SMALLINT     NOT NULL DEFAULT 0,
  step_key     VARCHAR(50)  DEFAULT NULL,
  started_at   DATETIME     DEFAULT NULL,
  completed_at DATETIME     DEFAULT NULL,
  attachment_name VARCHAR(255) DEFAULT NULL,  -- ไฟล์แนบของขั้นตอน (upload_event.php)
  attachment_path VARCHAR(255) DEFAULT NULL,
  attachment_size VARCHAR(30)  DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_case_events_case (case_id),
  CONSTRAINT fk_event_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- sla_steps: กรอบเวลาตามขั้นตอนการดำเนินงาน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sla_steps (
  id           INT          NOT NULL AUTO_INCREMENT,
  step_key     VARCHAR(50)  NOT NULL,
  track        VARCHAR(10)  NOT NULL DEFAULT 'legal', -- common | legal | general
  label        VARCHAR(200) NOT NULL,
  days_allowed INT          NOT NULL DEFAULT 1,
  sort_order   SMALLINT     NOT NULL DEFAULT 0,
  active       TINYINT(1)   NOT NULL DEFAULT 1,
  note         VARCHAR(300) DEFAULT NULL,
  updated_by   INT          DEFAULT NULL,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_step_key (step_key),
  CONSTRAINT fk_slastep_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- case_files: ไฟล์แนบ
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_files (
  id           INT          NOT NULL AUTO_INCREMENT,
  case_id      VARCHAR(20)  NOT NULL,
  filename     VARCHAR(300) NOT NULL,
  stored_name  VARCHAR(300) DEFAULT NULL,
  size_label   VARCHAR(50)  DEFAULT NULL,
  cls          ENUM('public','secret','topsecret','classified') NOT NULL DEFAULT 'public',
  kind           VARCHAR(10)  NOT NULL DEFAULT 'original',   -- original = ต้นฉบับ (ห้ามแก้) | signed = ฉบับลงนาม
  parent_file_id INT          DEFAULT NULL,                  -- ฉบับลงนาม: id ไฟล์ต้นฉบับ (root)
  source_file_id INT          DEFAULT NULL,                  -- ฉบับลงนาม: ไฟล์ที่นำมาลงนาม (ต้นฉบับหรือฉบับลงนามก่อนหน้า)
  signed_by      INT          DEFAULT NULL,
  signed_at      DATETIME     DEFAULT NULL,
  sign_note      TEXT         DEFAULT NULL,                  -- ข้อสั่งการที่ประทับในไฟล์
  sha256         CHAR(64)     DEFAULT NULL,
  stamp_meta     TEXT         DEFAULT NULL,                  -- JSON: หน้า/ตำแหน่ง/ขนาดกล่องลงนาม, sha256 ต้นทาง
  verify_code    VARCHAR(20)  DEFAULT NULL,                  -- ฉบับลงนาม: รหัสตรวจสอบใน QR (verify.php?c=)
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_case_files_case (case_id),
  KEY idx_case_files_parent (parent_file_id),
  KEY idx_case_files_verify (verify_code),
  CONSTRAINT fk_file_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- todo_items: รายการที่ต้องทำ (สำหรับ admin)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS todo_items (
  id           INT          NOT NULL AUTO_INCREMENT,
  user_id      INT          NOT NULL,
  title        VARCHAR(300) NOT NULL,
  detail       TEXT         DEFAULT NULL,
  done         TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_todo_user (user_id),
  CONSTRAINT fk_todo_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- sla_settings: ตั้งค่าระยะเวลา SLA รายสายงาน/หมวด
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sla_settings (
  id          INT          NOT NULL AUTO_INCREMENT,
  track       ENUM('discipline','legal','general') NOT NULL,
  cat         VARCHAR(100) NOT NULL,
  days        INT          NOT NULL DEFAULT 30,
  note        VARCHAR(300) DEFAULT NULL,
  updated_by  INT          DEFAULT NULL,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sla_track_cat (track, cat),
  CONSTRAINT fk_sla_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- audit_log: บันทึกการเข้าถึง (PDPA compliance)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id         INT          NOT NULL AUTO_INCREMENT,
  user_id    INT          DEFAULT NULL,
  action     VARCHAR(50)  NOT NULL,
  target_id  VARCHAR(50)  DEFAULT NULL,
  detail     TEXT         DEFAULT NULL,
  ip         VARCHAR(45)  DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_user   (user_id),
  KEY idx_audit_target (target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- case_tasks: งานย่อย 5 ขั้นตอนของแต่ละสำนวน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_tasks (
  id           INT          NOT NULL AUTO_INCREMENT,
  case_id      VARCHAR(20)  NOT NULL,
  task_no      TINYINT      NOT NULL,
  task_name    VARCHAR(200) NOT NULL,
  officer_id   VARCHAR(10)  DEFAULT NULL,
  start_date   DATE         DEFAULT NULL,
  due_date     DATE         DEFAULT NULL,
  status       ENUM('pending','in_progress','done') NOT NULL DEFAULT 'pending',
  progress     TINYINT      NOT NULL DEFAULT 0,
  note         TEXT         DEFAULT NULL,
  completed_at TIMESTAMP    NULL DEFAULT NULL,
  completed_by INT          DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_case_tasks_case (case_id),
  CONSTRAINT fk_ctask_case    FOREIGN KEY (case_id)      REFERENCES cases    (id) ON DELETE CASCADE,
  CONSTRAINT fk_ctask_officer FOREIGN KEY (officer_id)   REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_ctask_user    FOREIGN KEY (completed_by) REFERENCES users    (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- case_task_proposals: การเสนอมอบหมายงานขั้นตอนถัดไป
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_task_proposals (
  id               INT          NOT NULL AUTO_INCREMENT,
  case_id          VARCHAR(20)  NOT NULL,
  from_task_no     TINYINT      NOT NULL,
  to_task_no       TINYINT      NOT NULL,
  proposed_officer   VARCHAR(10)  DEFAULT NULL,
  proposed_groups    TEXT         DEFAULT NULL,
  proposed_personnel TEXT         DEFAULT NULL,
  proposed_by        INT          NOT NULL,
  propose_note       TEXT         DEFAULT NULL,
  next_due_date    DATE         DEFAULT NULL,
  status           ENUM('pending','approved','changed') NOT NULL DEFAULT 'pending',
  final_officer    VARCHAR(10)  DEFAULT NULL,
  final_group      VARCHAR(200) DEFAULT NULL,
  reviewed_by      INT          DEFAULT NULL,
  review_note      TEXT         DEFAULT NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at      TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_ctp_case (case_id),
  CONSTRAINT fk_ctp_case     FOREIGN KEY (case_id)          REFERENCES cases    (id) ON DELETE CASCADE,
  CONSTRAINT fk_ctp_prop_off FOREIGN KEY (proposed_officer) REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_ctp_fin_off  FOREIGN KEY (final_officer)    REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_ctp_prop_by  FOREIGN KEY (proposed_by)      REFERENCES users    (id) ON DELETE CASCADE,
  CONSTRAINT fk_ctp_rev_by   FOREIGN KEY (reviewed_by)      REFERENCES users    (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- calendar_events: กิจกรรมในปฏิทิน (ประชุม, นัดศาล, ฯลฯ)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS calendar_events (
  id            INT          NOT NULL AUTO_INCREMENT,
  event_type    ENUM('meeting','court','investigation','document','committee','sla_deadline') NOT NULL,
  title         VARCHAR(300) NOT NULL,
  event_date    DATE         NOT NULL,
  start_time    TIME         DEFAULT NULL,
  end_time      TIME         DEFAULT NULL,
  case_id       VARCHAR(20)  DEFAULT NULL,
  officer_id    VARCHAR(10)  DEFAULT NULL,
  created_by    INT          NOT NULL,
  note          TEXT         DEFAULT NULL,
  notif_3_sent  TINYINT(1)   NOT NULL DEFAULT 0,
  notif_7_sent  TINYINT(1)   NOT NULL DEFAULT 0,
  notif_over_sent TINYINT(1) NOT NULL DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cal_date (event_date),
  CONSTRAINT fk_cal_case    FOREIGN KEY (case_id)    REFERENCES cases    (id) ON DELETE SET NULL,
  CONSTRAINT fk_cal_officer FOREIGN KEY (officer_id) REFERENCES officers (id) ON DELETE SET NULL,
  CONSTRAINT fk_cal_user    FOREIGN KEY (created_by) REFERENCES users    (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- groups: กลุ่มผู้ใช้งาน
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `groups` (
  id          INT          NOT NULL AUTO_INCREMENT,
  name        VARCHAR(100) NOT NULL,
  leader_id   INT          DEFAULT NULL,
  leader_role VARCHAR(50)  DEFAULT NULL,
  dept_name   VARCHAR(200) DEFAULT NULL,
  recv_prefix VARCHAR(20)  DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_group_name (name),
  KEY idx_group_leader (leader_id),
  CONSTRAINT fk_group_leader FOREIGN KEY (leader_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- group_receipts: เลขรับภายในกลุ่ม (เกษียนถึงหัวหน้ากลุ่ม)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_receipts (
  id         INT          NOT NULL AUTO_INCREMENT,
  group_id   INT          NOT NULL,
  year       SMALLINT     NOT NULL,
  seq        INT          NOT NULL,
  recv_no    VARCHAR(40)  NOT NULL,
  case_id    VARCHAR(20)  DEFAULT NULL,
  note       TEXT         DEFAULT NULL,
  created_by INT          DEFAULT NULL,
  is_test    TINYINT(1)   NOT NULL DEFAULT 0,   -- 1 = เลขรับของสำนวนทดสอบ (ลำดับแยก ลงท้าย -TEST)
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_group_year_test_seq (group_id, year, is_test, seq),
  KEY idx_gr_case (case_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS group_roles (
  group_id INT         NOT NULL,
  role     VARCHAR(50) NOT NULL,
  PRIMARY KEY (group_id, role),
  CONSTRAINT fk_grole_group FOREIGN KEY (group_id) REFERENCES `groups` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- backup_log: ประวัติการสำรองข้อมูล (ใคร/เมื่อ/ขอบเขต/ช่วง)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS backup_log (
  id          INT          NOT NULL AUTO_INCREMENT,
  user_id     INT          DEFAULT NULL,
  user_name   VARCHAR(150) DEFAULT NULL,
  scope       VARCHAR(20)  NOT NULL,
  date_from   DATE         NOT NULL,
  date_to     DATE         NOT NULL,
  case_count  INT          NOT NULL DEFAULT 0,
  size_bytes  BIGINT       NOT NULL DEFAULT 0,
  ip          VARCHAR(64)  DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_backup_log_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- app_settings: การตั้งค่าระบบ (key-value)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
  `key`      VARCHAR(100) NOT NULL,
  `value`    TEXT         DEFAULT NULL,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO app_settings (`key`,`value`) VALUES ('case_id_prefix','CMP');
INSERT IGNORE INTO app_settings (`key`,`value`) VALUES ('office_name','สำนักนิติการ');

-- ----------------------------------------------------------------
-- group_members: ผู้ใช้หนึ่งคนสังกัดได้หลายกลุ่ม
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_members (
  group_id   INT       NOT NULL,
  user_id    INT       NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id),
  KEY idx_gm_user (user_id),
  CONSTRAINT fk_gm_group FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  CONSTRAINT fk_gm_user  FOREIGN KEY (user_id)  REFERENCES users(id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- notifications: การแจ้งเตือนในระบบ
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT          NOT NULL,
  case_id     VARCHAR(20)  NOT NULL,
  notif_type  VARCHAR(50)  NOT NULL,
  title       VARCHAR(300) NOT NULL,
  body        TEXT         DEFAULT NULL,
  read_at     DATETIME     DEFAULT NULL,
  created_at  DATETIME     NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id),
  KEY idx_notif_user (user_id, read_at),
  KEY idx_notif_case (case_id),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- notification_log: ป้องกันการแจ้งเตือนซ้ำ
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  case_id     VARCHAR(20) NOT NULL,
  notif_type  VARCHAR(50) NOT NULL,
  user_id     INT         NOT NULL,
  channel     VARCHAR(20) NOT NULL DEFAULT 'system',
  sent_at     DATETIME    NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id),
  KEY idx_nlog_lookup (case_id, notif_type, user_id, channel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- user_sessions: เซสชันที่เข้าสู่ระบบ — ใช้ระงับการใช้งานระยะไกล
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_sessions (
  id            INT          NOT NULL AUTO_INCREMENT,
  user_id       INT          NOT NULL,
  token_hash    CHAR(64)     NOT NULL,
  ip            VARCHAR(45)  DEFAULT NULL,
  user_agent    VARCHAR(255) DEFAULT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at    DATETIME     DEFAULT NULL,
  revoked_by    INT          DEFAULT NULL,
  revoke_reason VARCHAR(100) DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_us_token (token_hash),
  KEY idx_us_user (user_id, revoked_at),
  CONSTRAINT fk_us_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- login_attempts: จำกัดการเดาpassword / รหัส 2FA
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS login_attempts (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username     VARCHAR(100) NOT NULL,
  ip           VARCHAR(45)  NOT NULL,
  success      TINYINT(1)   NOT NULL DEFAULT 0,
  attempted_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_la_user (username, attempted_at),
  KEY idx_la_ip (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- circulars: หนังสือเวียน — แจ้งเตือนผู้ใช้ทุกคน และทุกคนเปิดอ่านได้
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS circulars (
  id          INT          NOT NULL AUTO_INCREMENT,
  subject     VARCHAR(300) NOT NULL,
  detail      TEXT         DEFAULT NULL,
  channel     VARCHAR(200) DEFAULT NULL,   -- ประเภทหน่วยงาน — หน่วยงานที่ส่ง
  agency      VARCHAR(200) DEFAULT NULL,
  priority    VARCHAR(20)  NOT NULL DEFAULT 'ปกติ',
  case_id     VARCHAR(20)  DEFAULT NULL,   -- เวียนจากสำนวนที่นำเข้าแล้ว (ทุกคนเปิดดูสำนวนนี้ได้)
  orig_doc_no VARCHAR(100) DEFAULT NULL,   -- เลขหนังสือเดิม
  created_by  INT          DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_circ_created (created_at),
  KEY idx_circ_case (case_id),
  CONSTRAINT fk_circ_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS circular_files (
  id           INT          NOT NULL AUTO_INCREMENT,
  circular_id  INT          NOT NULL,
  filename     VARCHAR(255) NOT NULL,
  stored_name  VARCHAR(100) NOT NULL,
  size_label   VARCHAR(30)  DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_cf_circ (circular_id),
  CONSTRAINT fk_cfile_circ FOREIGN KEY (circular_id) REFERENCES circulars (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS circular_reads (
  circular_id INT      NOT NULL,
  user_id     INT      NOT NULL,
  read_at     DATETIME NOT NULL DEFAULT NOW(),
  PRIMARY KEY (circular_id, user_id),
  CONSTRAINT fk_cread_circ FOREIGN KEY (circular_id) REFERENCES circulars (id) ON DELETE CASCADE,
  CONSTRAINT fk_cread_user FOREIGN KEY (user_id)     REFERENCES users (id)     ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- ai_providers: การเชื่อมto  LLM ภายนอก (ผู้ช่วย AI)
--   type: openai = OpenAI-compatible (OpenRouter, ThaiLLM, vLLM, Ollama ฯลฯ) · gemini = Google AI Studio
--   api_key เก็บฝั่งเซิร์ฟเวอร์เท่านั้น (เข้ารหัสด้วย config/ai_secret.key) — ไม่ส่งไปเบราว์เซอร์
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_providers (
  id               INT          NOT NULL AUTO_INCREMENT,
  name             VARCHAR(100) NOT NULL,
  type             VARCHAR(20)  NOT NULL DEFAULT 'openai',
  base_url         VARCHAR(300) NOT NULL,
  api_key          TEXT         DEFAULT NULL,
  extra_headers    TEXT         DEFAULT NULL,   -- "Header: value" ทีละบรรทัด ({API_KEY} = แทนด้วยคีย์)
  active           TINYINT(1)   NOT NULL DEFAULT 0,
  supports_tools   TINYINT(1)   NOT NULL DEFAULT 1,
  enabled_models   TEXT         DEFAULT NULL,   -- JSON array ของ model id ที่เปิดให้ผู้ใช้เลือก
  available_models MEDIUMTEXT   DEFAULT NULL,   -- JSON array ที่ได้จากการทดสอบการเชื่อมto ครั้งล่าสุด
  default_model    VARCHAR(200) DEFAULT NULL,
  model_caps       TEXT         DEFAULT NULL,   -- JSON {model_id: "chat"|"vision"|"ocr"} ความสามารถของแต่ละโมเดล (ไม่ระบุ = เดาจากชื่อ)
  sort_order       INT          NOT NULL DEFAULT 0,
  last_test_at     DATETIME     DEFAULT NULL,
  last_test_ok     TINYINT(1)   DEFAULT NULL,
  last_test_msg    VARCHAR(500) DEFAULT NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- disk_usage_log: การใช้พื้นที่ดิสก์รายวัน (แถวเดียวto วัน — ค่าล่าสุดของวัน)
--   บันทึกโดย api/disk.php และ api/cron.php · ใช้แสดงแนวโน้ม/คาดการณ์วันที่ดิสก์เต็ม
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS disk_usage_log (
  log_date       DATE      NOT NULL,
  total_bytes    BIGINT    NOT NULL DEFAULT 0,
  used_bytes     BIGINT    NOT NULL DEFAULT 0,
  free_bytes     BIGINT    NOT NULL DEFAULT 0,
  uploads_bytes  BIGINT    NOT NULL DEFAULT 0,
  uploads_files  INT       NOT NULL DEFAULT 0,
  db_bytes       BIGINT    NOT NULL DEFAULT 0,
  updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (log_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- user_signatures: ภาพลายเซ็นของผู้ใช้ (สูงสุด 5 to คน) — เก็บแบบเข้ารหัส AES-256-GCM
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_signatures (
  id          INT          NOT NULL AUTO_INCREMENT,
  user_id     INT          NOT NULL,
  label       VARCHAR(100) NOT NULL DEFAULT 'ลายเซ็น',
  image_enc   MEDIUMTEXT   NOT NULL,
  is_default  TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_sig_user (user_id),
  CONSTRAINT fk_user_sig_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- sign_requests: ขอให้ลงนามto กันหลายคนตามลำดับ (ฟีเจอร์ทดลอง)
--   current_file_id = ฉบับล่าสุดที่ผู้ลงนามคนถัดไปต้องลงนามto 
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sign_requests (
  id              INT          NOT NULL AUTO_INCREMENT,
  case_id         VARCHAR(20)  NOT NULL,
  root_file_id    INT          NOT NULL,
  current_file_id INT          NOT NULL,
  created_by      INT          NOT NULL,
  message         TEXT         DEFAULT NULL,
  status          VARCHAR(12)  NOT NULL DEFAULT 'pending',   -- pending | done | rejected | cancelled
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at     DATETIME     DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_sign_req_case (case_id),
  KEY idx_sign_req_root (root_file_id),
  CONSTRAINT fk_sign_req_case FOREIGN KEY (case_id) REFERENCES cases (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sign_request_steps (
  id              INT          NOT NULL AUTO_INCREMENT,
  request_id      INT          NOT NULL,
  step_no         INT          NOT NULL,
  user_id         INT          NOT NULL,
  status          VARCHAR(12)  NOT NULL DEFAULT 'waiting',   -- waiting | pending | signed | rejected | cancelled
  signed_file_id  INT          DEFAULT NULL,
  note            TEXT         DEFAULT NULL,                 -- เหตุผลที่ส่งคืน (ไม่ลงนาม)
  acted_at        DATETIME     DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_sign_step_req (request_id, step_no),
  KEY idx_sign_step_user (user_id, status),
  CONSTRAINT fk_sign_step_req FOREIGN KEY (request_id) REFERENCES sign_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_sign_step_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ----------------------------------------------------------------
-- user_certificates: ใบรับรองดิจิทัลส่วนตัว (.p12/.pfx) สำหรับลายเซ็นดิจิทัล PAdES (ฟีเจอร์ทดลอง — ระยะ 3)
--   เก็บไฟล์ .p12 แบบเข้ารหัส (AES-256-GCM) — ไม่เก็บpasswordของไฟล์ ผู้ใช้กรอกทุกครั้งที่ลงนาม
--   ตราประทับดิจิทัลของหน่วยงานเก็บใน app_settings (dsig_org_*)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_certificates (
  id          INT          NOT NULL AUTO_INCREMENT,
  user_id     INT          NOT NULL,
  p12_enc     MEDIUMTEXT   NOT NULL,
  subject     VARCHAR(500) DEFAULT NULL,
  issuer      VARCHAR(500) DEFAULT NULL,
  serial      VARCHAR(100) DEFAULT NULL,
  valid_from  DATETIME     DEFAULT NULL,
  valid_to    DATETIME     DEFAULT NULL,
  self_signed TINYINT(1)   NOT NULL DEFAULT 0,
  info_json   TEXT         DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_cert_user (user_id),
  CONSTRAINT fk_user_cert_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
