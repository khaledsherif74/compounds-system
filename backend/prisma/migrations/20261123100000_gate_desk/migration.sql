-- Gate desk (CP24): decisions on waiting cars, how the gate opened, and the plate ban list.
-- Banned plate columns are exact-match (utf8mb4_bin) like vehicles, so Arabic letter forms never merge.
-- AlterTable
ALTER TABLE `access_logs` ADD COLUMN `decidedAt` DATETIME(3) NULL,
    ADD COLUMN `decidedById` VARCHAR(191) NULL,
    ADD COLUMN `decision` VARCHAR(191) NULL,
    ADD COLUMN `method` VARCHAR(191) NULL,
    ADD COLUMN `needsApproval` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `banned_plates` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `plateLetters` VARCHAR(191) NOT NULL,
    `plateNumbers` VARCHAR(191) NOT NULL,
    `plateLettersNormalized` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `plateNumbersNormalized` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    `reason` TEXT NOT NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `banned_plates_site_plate_key`(`siteId`, `plateLettersNormalized`, `plateNumbersNormalized`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `banned_plates` ADD CONSTRAINT `banned_plates_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

