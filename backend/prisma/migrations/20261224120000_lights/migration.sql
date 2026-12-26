-- CreateTable
CREATE TABLE `lights` (
    `id` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `area` VARCHAR(191) NOT NULL,
    `deviceId` VARCHAR(191) NULL,
    `channel` INTEGER NOT NULL DEFAULT 0,
    `isOn` BOOLEAN NOT NULL DEFAULT false,
    `online` BOOLEAN NOT NULL DEFAULT true,
    `watts` DOUBLE NULL,
    `energyWh` DOUBLE NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `lights_siteId_idx`(`siteId`),
    UNIQUE INDEX `lights_device_channel_key`(`deviceId`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `light_energy` (
    `lightId` VARCHAR(191) NOT NULL,
    `siteId` VARCHAR(191) NOT NULL,
    `hour` DATETIME(3) NOT NULL,
    `wh` DOUBLE NOT NULL,

    INDEX `light_energy_siteId_hour_idx`(`siteId`, `hour`),
    PRIMARY KEY (`lightId`, `hour`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `lights` ADD CONSTRAINT `lights_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `light_energy` ADD CONSTRAINT `light_energy_lightId_fkey` FOREIGN KEY (`lightId`) REFERENCES `lights`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

