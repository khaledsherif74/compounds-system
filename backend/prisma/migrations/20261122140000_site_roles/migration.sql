-- AlterTable
ALTER TABLE `memberships` MODIFY `role` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD') NOT NULL;

-- CreateTable
CREATE TABLE `site_role_rights` (
    `siteId` VARCHAR(191) NOT NULL,
    `role` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD') NOT NULL,
    `permissions` JSON NOT NULL,
    `menuHidden` JSON NOT NULL,
    `scopes` JSON NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`siteId`, `role`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `site_role_rights` ADD CONSTRAINT `site_role_rights_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

