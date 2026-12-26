-- CP13 (C2): the unit carries its owner (one owner can have more than one unit, design screen 05),
-- tenants (TENANT site role + tenancies, design screen 06). Replaces memberships.unitId from CP12.

-- 1. owner on the unit, copied from the CP12 link
ALTER TABLE `units` ADD COLUMN `ownerId` VARCHAR(191) NULL;

UPDATE `units` u
JOIN `memberships` m ON m.`unitId` = u.`id` AND m.`role` = 'OWNER'
SET u.`ownerId` = m.`userId`;

CREATE INDEX `units_ownerId_idx` ON `units`(`ownerId`);

ALTER TABLE `units` ADD CONSTRAINT `units_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 2. drop the CP12 membership -> unit link
ALTER TABLE `memberships` DROP FOREIGN KEY `memberships_unitId_fkey`;

DROP INDEX `memberships_unitId_idx` ON `memberships`;

ALTER TABLE `memberships` DROP COLUMN `unitId`;

-- 3. tenant role
ALTER TABLE `memberships` MODIFY `role` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT') NOT NULL;

-- 4. tenancies
CREATE TABLE `tenancies` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'ENDED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `ownerApprovedAt` DATETIME(3) NULL,
    `confirmedAt` DATETIME(3) NULL,
    `confirmedById` VARCHAR(191) NULL,
    `endedAt` DATETIME(3) NULL,
    `endedById` VARCHAR(191) NULL,
    `reason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `tenancies_siteId_status_idx`(`siteId`, `status`),
    INDEX `tenancies_unitId_idx`(`unitId`),
    INDEX `tenancies_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `tenancies` ADD CONSTRAINT `tenancies_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `tenancies` ADD CONSTRAINT `tenancies_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `tenancies` ADD CONSTRAINT `tenancies_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
