-- CP12 (C1): units (code unique per compound) and the membership -> unit link.
-- memberships.unitCode stays (kept in step by the app) until T14 drops it.

-- AlterTable
ALTER TABLE `memberships` ADD COLUMN `unitId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `units` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `units_site_code_key`(`siteId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `memberships_unitId_idx` ON `memberships`(`unitId`);

-- AddForeignKey
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `units` ADD CONSTRAINT `units_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Backfill: one unit per existing (compound, unit code); type unknown (NULL) until someone sets it.
INSERT INTO `units` (`id`, `siteId`, `code`, `type`, `createdAt`, `updatedAt`)
SELECT UUID(), `siteId`, TRIM(`unitCode`), NULL, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `memberships`
WHERE `unitCode` IS NOT NULL AND TRIM(`unitCode`) <> ''
GROUP BY `siteId`, TRIM(`unitCode`);

UPDATE `memberships` m
JOIN `units` u ON u.`siteId` = m.`siteId` AND u.`code` = TRIM(m.`unitCode`)
SET m.`unitId` = u.`id`
WHERE m.`unitCode` IS NOT NULL;
