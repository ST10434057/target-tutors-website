CREATE TABLE IF NOT EXISTS contact_enquiries (
 id CHAR(36) PRIMARY KEY,
 name_enc MEDIUMBLOB NOT NULL,
 email_hash CHAR(64) NOT NULL,
 email_enc MEDIUMBLOB NOT NULL,
 contact_no_enc MEDIUMBLOB NULL,
 enquiry_enc MEDIUMBLOB NOT NULL,
 status ENUM('new','read','closed') NOT NULL DEFAULT 'new',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_contact_status_created(status,created_at),
 KEY ix_contact_email_hash(email_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
