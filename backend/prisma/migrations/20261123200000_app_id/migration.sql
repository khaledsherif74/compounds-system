-- AlterTable
ALTER TABLE `access_logs` ADD COLUMN `personName` VARCHAR(191) NULL,
    ADD COLUMN `unitCode` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `household_members` ADD COLUMN `userId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `memberships` ADD COLUMN `appIdSecret` VARCHAR(191) NULL,
    MODIFY `role` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD', 'HOUSEHOLD') NOT NULL;

-- AlterTable
ALTER TABLE `site_custom_roles` MODIFY `baseRole` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD', 'HOUSEHOLD') NOT NULL;

-- AlterTable
ALTER TABLE `site_role_rights` DROP PRIMARY KEY,
    MODIFY `role` ENUM('MANAGER', 'SUPERVISOR', 'OWNER', 'TENANT', 'OFFICE', 'GUARD', 'HOUSEHOLD') NOT NULL,
    ADD PRIMARY KEY (`siteId`, `role`);

-- CreateIndex
CREATE INDEX `household_members_userId_idx` ON `household_members`(`userId`);

-- AddForeignKey
ALTER TABLE `household_members` ADD CONSTRAINT `household_members_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

