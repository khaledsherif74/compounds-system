-- CP9 (S4): gate camera stream address (TEXT: may hold a password; Elhelb only) and the machine that reads the gate.

-- AlterTable
ALTER TABLE `gates` ADD COLUMN `cameraStreamUrl` TEXT NULL,
    ADD COLUMN `machineId` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `gates_machineId_idx` ON `gates`(`machineId`);

-- AddForeignKey
ALTER TABLE `gates` ADD CONSTRAINT `gates_machineId_fkey` FOREIGN KEY (`machineId`) REFERENCES `machines`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

