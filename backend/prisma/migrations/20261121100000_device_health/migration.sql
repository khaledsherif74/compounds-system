-- CP8 (S2): gate machines, their cameras and device errors for the System Admin health pages.
-- Generated with prisma migrate diff against the dev DB (no drift before this file).

-- CreateTable
CREATE TABLE `machines` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `deviceType` VARCHAR(191) NULL,
    `keyHash` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastSeenAt` DATETIME(3) NULL,
    `cpuTemp` DOUBLE NULL,
    `ramPct` DOUBLE NULL,
    `diskFreePct` DOUBLE NULL,
    `uptimeSeconds` INTEGER NULL,
    `version` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `machines_keyHash_key`(`keyHash`),
    INDEX `machines_siteId_idx`(`siteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cameras` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `machineId` VARCHAR(191) NOT NULL,
    `gateId` VARCHAR(191) NULL,
    `key` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `streaming` BOOLEAN NOT NULL DEFAULT false,
    `fps` DOUBLE NULL,
    `lastPlateAt` DATETIME(3) NULL,
    `avgReadMs` INTEGER NULL,
    `lowConfidencePct` DOUBLE NULL,
    `reportedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `cameras_siteId_idx`(`siteId`),
    INDEX `cameras_gateId_idx`(`gateId`),
    UNIQUE INDEX `cameras_machineId_key_key`(`machineId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_errors` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `machineId` VARCHAR(191) NULL,
    `gateId` VARCHAR(191) NULL,
    `level` ENUM('CRITICAL', 'WARNING') NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `message` TEXT NOT NULL,
    `count` INTEGER NOT NULL DEFAULT 1,
    `firstSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `system_errors_siteId_resolvedAt_idx`(`siteId`, `resolvedAt`),
    INDEX `system_errors_machineId_idx`(`machineId`),
    INDEX `system_errors_gateId_idx`(`gateId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `machines` ADD CONSTRAINT `machines_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cameras` ADD CONSTRAINT `cameras_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cameras` ADD CONSTRAINT `cameras_machineId_fkey` FOREIGN KEY (`machineId`) REFERENCES `machines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cameras` ADD CONSTRAINT `cameras_gateId_fkey` FOREIGN KEY (`gateId`) REFERENCES `gates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_errors` ADD CONSTRAINT `system_errors_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_errors` ADD CONSTRAINT `system_errors_machineId_fkey` FOREIGN KEY (`machineId`) REFERENCES `machines`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_errors` ADD CONSTRAINT `system_errors_gateId_fkey` FOREIGN KEY (`gateId`) REFERENCES `gates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

