-- CP14 (C3/C5): plate unique per compound (was global), block a car, turn an employee off, work hours, model.
-- The new unique index is created before the old one is dropped (never a moment without one).

CREATE UNIQUE INDEX `vehicles_site_plate_key` ON `vehicles`(`siteId`, `plateLettersNormalized`, `plateNumbersNormalized`);

DROP INDEX `vehicles_plateLettersNormalized_plateNumbersNormalized_key` ON `vehicles`;

ALTER TABLE `vehicles` ADD COLUMN `employeeHours` VARCHAR(191) NULL,
    ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `isBlocked` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `model` VARCHAR(191) NULL;
