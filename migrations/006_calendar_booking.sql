-- v5.2.0: tutor availability, privacy-safe parent booking and richer calendar support.
CREATE TABLE IF NOT EXISTS tutor_availability_rules (
 id CHAR(36) PRIMARY KEY,
 tutor_user_id CHAR(36) NOT NULL,
 day_of_week TINYINT UNSIGNED NOT NULL,
 start_time CHAR(5) NOT NULL,
 end_time CHAR(5) NOT NULL,
 slot_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 60,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 KEY ix_availability_tutor_day(tutor_user_id,active,day_of_week,start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tutor_availability_blocks (
 id CHAR(36) PRIMARY KEY,
 tutor_user_id CHAR(36) NOT NULL,
 start_at DATETIME(3) NOT NULL,
 end_at DATETIME(3) NOT NULL,
 reason_enc BLOB NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_availability_block_tutor_time(tutor_user_id,start_at,end_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE lessons ADD COLUMN IF NOT EXISTS booking_source ENUM('hq','tutor','parent') NOT NULL DEFAULT 'hq' AFTER status;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS mode ENUM('online','in_person','hybrid') NOT NULL DEFAULT 'online' AFTER booking_source;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS meeting_note_enc BLOB NULL AFTER mode;
ALTER TABLE lessons ADD KEY IF NOT EXISTS ix_lessons_status_time(status,start_at,end_at);
