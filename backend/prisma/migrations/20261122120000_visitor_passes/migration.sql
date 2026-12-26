-- CreateTable
CREATE TABLE `visitor_passes` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `invitedById` VARCHAR(191) NOT NULL,
    `kind` ENUM('GUEST', 'DELIVERY') NOT NULL DEFAULT 'GUEST',
    `visitorName` VARCHAR(191) NOT NULL,
    `visitorPhone` VARCHAR(191) NULL,
    `code` VARCHAR(191) NOT NULL,
    `day` CHAR(10) NOT NULL,
    `slot` INTEGER NOT NULL,
    `validUntil` DATETIME(3) NOT NULL,
    `arrivedAt` DATETIME(3) NULL,
    `arrivedGateId` VARCHAR(191) NULL,
    `leftAt` DATETIME(3) NULL,
    `plateNumber` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `visitor_passes_code_key`(`code`),
    INDEX `visitor_passes_siteId_day_idx`(`siteId`, `day`),
    INDEX `visitor_passes_invitedById_idx`(`invitedById`),
    INDEX `visitor_passes_arrivedGateId_idx`(`arrivedGateId`),
    UNIQUE INDEX `visitor_passes_unit_day_slot_key`(`unitId`, `day`, `slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `visitor_passes` ADD CONSTRAINT `visitor_passes_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `visitor_passes` ADD CONSTRAINT `visitor_passes_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `visitor_passes` ADD CONSTRAINT `visitor_passes_invitedById_fkey` FOREIGN KEY (`invitedById`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `visitor_passes` ADD CONSTRAINT `visitor_passes_arrivedGateId_fkey` FOREIGN KEY (`arrivedGateId`) REFERENCES `gates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

