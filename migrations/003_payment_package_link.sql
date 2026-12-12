ALTER TABLE payments ADD COLUMN IF NOT EXISTS package_id CHAR(36) NULL AFTER parent_user_id;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS hours_credit DECIMAL(8,2) NOT NULL DEFAULT 0 AFTER amount_cents;
ALTER TABLE payments ADD KEY IF NOT EXISTS ix_payment_package(package_id,created_at);
