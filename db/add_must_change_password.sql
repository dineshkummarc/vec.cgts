-- migration: บังคับเปลี่ยนpasswordเมื่อเข้าใช้ครั้งแรก + เติมคอลัมน์/ตารางที่ schema.sql เคยขาด
-- (การติดตั้งด้วย install.php ก่อนหน้านี้จะไม่มี users.email ทำให้หน้า "จัดการผู้ใช้" แสดง 0 บัญชี)
-- รันซ้ำได้
SET NAMES utf8mb4;

ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(200) DEFAULT NULL AFTER display_name;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER can_manage_users;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS origin_case_id VARCHAR(20) DEFAULT NULL AFTER created_by;

CREATE TABLE IF NOT EXISTS group_members (
  group_id   INT       NOT NULL,
  user_id    INT       NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id),
  KEY idx_gm_user (user_id),
  CONSTRAINT fk_gm_group FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE,
  CONSTRAINT fk_gm_user  FOREIGN KEY (user_id)  REFERENCES users(id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO group_members (group_id, user_id)
  SELECT g.id, u.id FROM users u JOIN `groups` g ON g.name = u.group_name
  WHERE u.group_name IS NOT NULL AND u.group_name <> '';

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
