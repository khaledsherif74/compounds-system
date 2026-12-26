-- CP15: license back photo (storage key or old link), camera on/off by management (C7).

-- AlterTable
ALTER TABLE `cameras` ADD COLUMN `isEnabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `offReason` TEXT NULL;

-- AlterTable
ALTER TABLE `vehicles` ADD COLUMN `licenseBackImage` TEXT NULL;

