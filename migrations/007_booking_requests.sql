-- v5.3.0: parent booking requests require HQ approval before becoming calendar lessons.
CREATE TABLE IF NOT EXISTS booking_requests (
 id CHAR(36) PRIMARY KEY,
 parent_user_id CHAR(36) NOT NULL,
 learner_id CHAR(36) NOT NULL,
 tutor_user_id CHAR(36) NOT NULL,
 subject VARCHAR(120) NOT NULL,
 start_at DATETIME(3) NOT NULL,
 end_at DATETIME(3) NOT NULL,
 mode ENUM('online','in_person','hybrid') NOT NULL DEFAULT 'online',
 note_enc BLOB NULL,
 status ENUM('pending','approved','declined','cancelled') NOT NULL DEFAULT 'pending',
 requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 decided_at DATETIME(3) NULL,
 decided_by CHAR(36) NULL,
 lesson_id CHAR(36) NULL,
 KEY ix_booking_request_parent(parent_user_id,status,requested_at),
 KEY ix_booking_request_hq(status,requested_at),
 KEY ix_booking_request_tutor_time(tutor_user_id,status,start_at,end_at),
 KEY ix_booking_request_learner_time(learner_id,status,start_at,end_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
