-- AlterTable: who (role at that moment) and why (free text, e.g. gate switched off)
ALTER TABLE `audit_logs` ADD COLUMN `role` VARCHAR(191) NULL,
    ADD COLUMN `reason` TEXT NULL;

-- Append-only: an audit row can never be changed.
-- Note: a foreign-key action (users.id ON DELETE SET NULL) does NOT fire triggers in MySQL,
-- so deleting a user still sets audit_logs.userId to NULL. The `role` column keeps the "who".
CREATE TRIGGER `audit_logs_block_update`
BEFORE UPDATE ON `audit_logs`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';

-- Rows are kept 5 years. Only rows older than 5 years may be deleted (retention job).
-- Keep the number 5 in sync with AUDIT_RETENTION_YEARS in src/utils/auditRetention.js.
CREATE TRIGGER `audit_logs_block_delete`
BEFORE DELETE ON `audit_logs`
FOR EACH ROW
BEGIN
  IF OLD.`createdAt` > (UTC_TIMESTAMP(3) - INTERVAL 5 YEAR) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs rows must be kept for 5 years';
  END IF;
END;
