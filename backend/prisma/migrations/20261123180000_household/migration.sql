-- CreateTable
CREATE TABLE `household_members` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `kind` ENUM('FAMILY', 'DRIVER', 'MAID') NOT NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `relation` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `isChild` BOOLEAN NOT NULL DEFAULT false,
    `idFront` TEXT NOT NULL,
    `idBack` TEXT NULL,
    `canInvite` BOOLEAN NOT NULL DEFAULT false,
    `vehicleId` VARCHAR(191) NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `validUntil` DATETIME(3) NULL,
    `addedById` VARCHAR(191) NOT NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `rejectReason` TEXT NULL,
    `pausedAt` DATETIME(3) NULL,
    `pausedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `household_members_siteId_status_idx`(`siteId`, `status`),
    INDEX `household_members_unitId_idx`(`unitId`),
    INDEX `household_members_vehicleId_idx`(`vehicleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `household_members` ADD CONSTRAINT `household_members_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `household_members` ADD CONSTRAINT `household_members_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `household_members` ADD CONSTRAINT `household_members_vehicleId_fkey` FOREIGN KEY (`vehicleId`) REFERENCES `vehicles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

