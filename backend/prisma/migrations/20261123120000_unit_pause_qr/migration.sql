-- AlterTable
ALTER TABLE `access_logs` ADD COLUMN `visitorPassId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `units` ADD COLUMN `pauseReason` TEXT NULL,
    ADD COLUMN `pausedAt` DATETIME(3) NULL,
    ADD COLUMN `pausedById` VARCHAR(191) NULL,
    ADD COLUMN `visitorsPaused` BOOLEAN NOT NULL DEFAULT false;

