-- Delete site (screen 34): ARCHIVED = kept and hidden, can be restored; DELETED = data removed, row kept as a tombstone for the 5-year audit log.

-- AlterTable
ALTER TABLE `sites` MODIFY `status` ENUM('ACTIVE', 'SUSPENDED', 'ARCHIVED', 'DELETED') NOT NULL DEFAULT 'ACTIVE';

