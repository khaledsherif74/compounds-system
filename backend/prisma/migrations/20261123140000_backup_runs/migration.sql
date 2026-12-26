-- CreateTable
CREATE TABLE `backup_runs` (
    `id` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NOT NULL,
    `finishedAt` DATETIME(3) NULL,
    `ok` BOOLEAN NOT NULL DEFAULT false,
    `file` VARCHAR(191) NULL,
    `sizeBytes` INTEGER NULL,
    `tables` INTEGER NULL,
    `rows` INTEGER NULL,
    `error` TEXT NULL,

    INDEX `backup_runs_startedAt_idx`(`startedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

