-- v5.1.0: allow an HQ owner/admin account to also operate as a tutor without weakening HQ security.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_tutor TINYINT(1) NOT NULL DEFAULT 0 AFTER status;
UPDATE users SET is_tutor=1 WHERE role='tutor';
