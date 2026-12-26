-- DropForeignKey
ALTER TABLE `gates` DROP FOREIGN KEY `gates_siteId_fkey`;

-- DropForeignKey
ALTER TABLE `vehicles` DROP FOREIGN KEY `vehicles_siteId_fkey`;

-- AlterTable
ALTER TABLE `audit_logs` DROP COLUMN `updatedAt`;

-- AlterTable
ALTER TABLE `gates` MODIFY `siteId` VARCHAR(191) NOT NULL;

-- AlterTable
ALTER TABLE `users` DROP COLUMN `maxVehicles`,
    DROP COLUMN `role`,
    DROP COLUMN `unitCode`;

-- AlterTable
ALTER TABLE `vehicles` MODIFY `siteId` VARCHAR(191) NOT NULL;

-- AddForeignKey
ALTER TABLE `gates` ADD CONSTRAINT `gates_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

