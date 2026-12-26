-- AlterTable
ALTER TABLE `memberships` ADD COLUMN `customRoleId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `site_custom_roles` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `baseRole` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD') NOT NULL,
    `permissions` JSON NULL,
    `menuHidden` JSON NULL,
    `scopes` JSON NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `site_custom_roles_siteId_name_key`(`siteId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `memberships_customRoleId_idx` ON `memberships`(`customRoleId`);

-- AddForeignKey
ALTER TABLE `memberships` ADD CONSTRAINT `memberships_customRoleId_fkey` FOREIGN KEY (`customRoleId`) REFERENCES `site_custom_roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `site_custom_roles` ADD CONSTRAINT `site_custom_roles_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

