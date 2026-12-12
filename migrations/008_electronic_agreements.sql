CREATE TABLE IF NOT EXISTS website_agreements (
 id VARCHAR(64) PRIMARY KEY,
 status ENUM('signed','void') NOT NULL DEFAULT 'signed',
 version VARCHAR(64) NOT NULL,
 document_sha256 CHAR(64) NOT NULL,
 signer_email_hash CHAR(64) NOT NULL,
 details_enc MEDIUMBLOB NOT NULL,
 signature_evidence_enc MEDIUMBLOB NOT NULL,
 pdf_storage_key VARCHAR(255) NOT NULL,
 pdf_sha256 CHAR(64) NOT NULL,
 download_token_hash CHAR(64) NOT NULL UNIQUE,
 download_expires_at DATETIME(3) NOT NULL,
 email_status ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
 email_error_enc MEDIUMBLOB NULL,
 signed_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 KEY ix_website_agreement_email (signer_email_hash,signed_at),
 KEY ix_website_agreement_status (status,signed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
