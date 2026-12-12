-- MariaDB foundation for Target Tutors. utf8mb4/InnoDB only.
CREATE TABLE IF NOT EXISTS users (
 id CHAR(36) PRIMARY KEY,
 role ENUM('hq','parent','tutor','student') NOT NULL,
 email VARCHAR(254) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,
 status ENUM('active','disabled','pending') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_users_email(email), KEY ix_users_role_status(role,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS sessions (
 id_hash CHAR(64) PRIMARY KEY,user_id CHAR(36) NOT NULL,created_at DATETIME(3) NOT NULL,last_seen_at DATETIME(3) NOT NULL,absolute_expires_at DATETIME(3) NOT NULL,mfa_verified_at DATETIME(3) NULL,revoked_at DATETIME(3) NULL,
 CONSTRAINT fk_sessions_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 KEY ix_sessions_user_active(user_id,revoked_at,absolute_expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS learners (
 id CHAR(36) PRIMARY KEY,parent_user_id CHAR(36) NOT NULL,student_user_id CHAR(36) NULL,first_name_enc MEDIUMBLOB NOT NULL,last_name_enc MEDIUMBLOB NOT NULL,grade VARCHAR(32),school_enc MEDIUMBLOB NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_learner_parent(parent_user_id),KEY ix_learner_student(student_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tutor_assignments (
 id CHAR(36) PRIMARY KEY,tutor_user_id CHAR(36) NOT NULL,learner_id CHAR(36) NOT NULL,subject VARCHAR(120) NOT NULL,active TINYINT(1) NOT NULL DEFAULT 1,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_assignment(tutor_user_id,learner_id,subject),KEY ix_assignment_learner_active(learner_id,active),KEY ix_assignment_tutor_active(tutor_user_id,active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS lessons (
 id CHAR(36) PRIMARY KEY,learner_id CHAR(36) NOT NULL,tutor_user_id CHAR(36) NOT NULL,subject VARCHAR(120) NOT NULL,start_at DATETIME(3) NOT NULL,end_at DATETIME(3) NOT NULL,status ENUM('scheduled','completed','cancelled') NOT NULL DEFAULT 'scheduled',attendance VARCHAR(32) NULL,session_notes_enc MEDIUMBLOB NULL,effort TINYINT NULL,understanding TINYINT NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 KEY ix_lessons_tutor_time(tutor_user_id,start_at,end_at,status),KEY ix_lessons_learner_time(learner_id,start_at,end_at,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS payments (
 id CHAR(36) PRIMARY KEY,parent_user_id CHAR(36) NOT NULL,provider ENUM('payfast','eft','manual') NOT NULL,provider_reference VARCHAR(190) NOT NULL,amount_cents BIGINT NOT NULL,status ENUM('pending','paid','failed','refunded') NOT NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),paid_at DATETIME(3) NULL,
 UNIQUE KEY uq_payment_provider_ref(provider,provider_reference),KEY ix_payment_parent_created(parent_user_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS hour_ledger (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,parent_user_id CHAR(36) NOT NULL,learner_id CHAR(36) NULL,idempotency_key VARCHAR(190) NOT NULL,hours_delta DECIMAL(8,2) NOT NULL,entry_type VARCHAR(64) NOT NULL,reference_id VARCHAR(190) NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_hour_ledger_idempotency(idempotency_key),KEY ix_hour_ledger_parent(parent_user_id,created_at),KEY ix_hour_ledger_learner(learner_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS highlights (
 id CHAR(36) PRIMARY KEY,client_user_id CHAR(36) NOT NULL,page VARCHAR(120),comment_enc MEDIUMBLOB NOT NULL,status ENUM('open','complete') NOT NULL DEFAULT 'open',created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),completed_at DATETIME(3) NULL,
 KEY ix_highlight_client_status(client_user_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS highlight_remakes (
 id CHAR(36) PRIMARY KEY,highlight_id CHAR(36) NOT NULL,reason_enc MEDIUMBLOB NOT NULL,status ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending',no_charge TINYINT(1) NOT NULL DEFAULT 0,requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),decided_at DATETIME(3) NULL,
 UNIQUE KEY uq_pending_remake(highlight_id,status),KEY ix_remake_highlight_status(highlight_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS agreements (
 id CHAR(36) PRIMARY KEY,owner_user_id CHAR(36) NOT NULL,version VARCHAR(64) NOT NULL,document_sha256 CHAR(64) NOT NULL,status ENUM('pending','signed','void') NOT NULL DEFAULT 'pending',signed_at DATETIME(3) NULL,signature_evidence_enc MEDIUMBLOB NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),KEY ix_agreement_owner_status(owner_user_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS documents (
 id CHAR(36) PRIMARY KEY,owner_user_id CHAR(36) NULL,learner_id CHAR(36) NULL,storage_key VARCHAR(255) NOT NULL,original_name_enc BLOB NOT NULL,mime_type VARCHAR(120) NOT NULL,size_bytes BIGINT NOT NULL,sha256 CHAR(64) NOT NULL,visibility ENUM('hq','tutor','family','student') NOT NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),deleted_at DATETIME(3) NULL,
 KEY ix_document_owner(owner_user_id,deleted_at,created_at),KEY ix_document_learner(learner_id,visibility,deleted_at,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS audit_log (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,actor_user_id CHAR(36) NULL,action VARCHAR(120) NOT NULL,entity_type VARCHAR(80) NOT NULL,entity_id VARCHAR(190) NULL,metadata_json JSON NULL,created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),KEY ix_audit_actor(actor_user_id,created_at),KEY ix_audit_entity(entity_type,entity_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
