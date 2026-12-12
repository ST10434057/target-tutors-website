-- Security/session columns required by v4.2.0. Apply after 001_core.sql.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS role ENUM('hq','parent','tutor','student') NOT NULL AFTER user_id;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS csrf_hash CHAR(64) NOT NULL AFTER mfa_verified_at;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS trusted TINYINT(1) NOT NULL DEFAULT 0 AFTER revoked_at;

CREATE TABLE IF NOT EXISTS applications (
 id CHAR(36) PRIMARY KEY,
 kind ENUM('student','tutor') NOT NULL,
 status ENUM('new','reviewing','approved','declined','converted') NOT NULL DEFAULT 'new',
 applicant_email_hash CHAR(64) NOT NULL,
 payload_enc MEDIUMBLOB NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 reviewed_at DATETIME(3) NULL,
 converted_at DATETIME(3) NULL,
 KEY ix_application_status_created(status,created_at),
 KEY ix_application_email_hash(applicant_email_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS assessments (
 id CHAR(36) PRIMARY KEY,
 learner_id CHAR(36) NOT NULL,
 tutor_user_id CHAR(36) NOT NULL,
 subject VARCHAR(120) NOT NULL,
 title VARCHAR(180) NOT NULL,
 percentage DECIMAL(5,2) NULL,
 notes_enc MEDIUMBLOB NULL,
 assessed_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_assessment_learner_time(learner_id,assessed_at),
 KEY ix_assessment_tutor_time(tutor_user_id,assessed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS progress_reports (
 id CHAR(36) PRIMARY KEY,
 learner_id CHAR(36) NOT NULL,
 tutor_user_id CHAR(36) NOT NULL,
 period_start DATE NOT NULL,
 period_end DATE NOT NULL,
 status ENUM('draft','submitted','approved','rejected','published') NOT NULL DEFAULT 'draft',
 summary_enc MEDIUMBLOB NULL,
 evidence_json JSON NOT NULL,
 pdf_storage_key VARCHAR(255) NULL,
 submitted_at DATETIME(3) NULL,
 reviewed_at DATETIME(3) NULL,
 reviewed_by CHAR(36) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_report_period(learner_id,tutor_user_id,period_start,period_end),
 KEY ix_report_learner_status(learner_id,status,period_end),
 KEY ix_report_tutor_status(tutor_user_id,status,period_end)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS packages (
 id CHAR(36) PRIMARY KEY,
 code VARCHAR(64) NOT NULL,
 name VARCHAR(160) NOT NULL,
 hours DECIMAL(8,2) NOT NULL,
 price_cents BIGINT NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_package_code(code),
 KEY ix_package_active(active,name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notification_queue (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 notification_key VARCHAR(255) NOT NULL,
 type VARCHAR(80) NOT NULL,
 user_id CHAR(36) NOT NULL,
 reference_id VARCHAR(190) NULL,
 due_at DATETIME(3) NOT NULL,
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 sent_at DATETIME(3) NULL,
 cancelled_at DATETIME(3) NULL,
 last_error VARCHAR(500) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_notification_key(notification_key),
 KEY ix_notification_due(sent_at,cancelled_at,due_at,attempts),
 KEY ix_notification_user(user_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS mfa_challenges (
 session_id_hash CHAR(64) PRIMARY KEY,
 code_hash CHAR(64) NOT NULL,
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 5,
 expires_at DATETIME(3) NOT NULL,
 used_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_mfa_expiry(expires_at,used_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
