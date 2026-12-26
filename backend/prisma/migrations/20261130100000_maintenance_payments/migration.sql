-- CreateTable
CREATE TABLE `maintenance_payments` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `ownerId` VARCHAR(191) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `amount` DECIMAL(12, 2) NULL,
    `note` TEXT NULL,
    `recordedById` VARCHAR(191) NULL,
    `paidAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `maintenance_payments_site_owner_month_key`(`siteId`, `ownerId`, `month`),
    INDEX `maintenance_payments_siteId_month_idx`(`siteId`, `month`),
    INDEX `maintenance_payments_ownerId_idx`(`ownerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `maintenance_payments` ADD CONSTRAINT `maintenance_payments_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_payments` ADD CONSTRAINT `maintenance_payments_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
