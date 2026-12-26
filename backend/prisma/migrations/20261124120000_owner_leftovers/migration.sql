-- AlterTable
ALTER TABLE `owner_requests` MODIFY `kind` ENUM('CAR_EDIT', 'CAR_REMOVE', 'MORE_CARS', 'PHONE_CHANGE', 'MORE_PEOPLE') NOT NULL;

-- AlterTable
ALTER TABLE `units` ADD COLUMN `householdExtra` JSON NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `photo` TEXT NULL;
