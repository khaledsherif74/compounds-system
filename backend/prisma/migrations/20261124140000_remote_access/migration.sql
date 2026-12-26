-- AlterTable
ALTER TABLE `machines` ADD COLUMN `remoteAddress` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `machine_commands` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `machineId` VARCHAR(191) NOT NULL,
    `kind` ENUM('REBOOT', 'RESTART_SERVICE', 'UPDATE', 'GET_LOGS', 'TEST_CAMERA') NOT NULL,
    `status` ENUM('QUEUED', 'SENT', 'DONE', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `payload` JSON NULL,
    `reason` TEXT NULL,
    `requestedById` VARCHAR(191) NULL,
    `output` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sentAt` DATETIME(3) NULL,
    `doneAt` DATETIME(3) NULL,

    INDEX `machine_commands_machineId_status_idx`(`machineId`, `status`),
    INDEX `machine_commands_siteId_idx`(`siteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `machine_commands` ADD CONSTRAINT `machine_commands_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machine_commands` ADD CONSTRAINT `machine_commands_machineId_fkey` FOREIGN KEY (`machineId`) REFERENCES `machines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
