-- CreateTable
CREATE TABLE `site_settings` (
    `siteId` VARCHAR(191) NOT NULL,
    `rules` JSON NULL,
    `gateRules` JSON NULL,
    `notifications` JSON NULL,
    `lists` JSON NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`siteId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `site_settings` ADD CONSTRAINT `site_settings_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

