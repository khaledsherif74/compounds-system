-- AlterTable: per-gate Shelly device address for the entry and the exit barrier.
-- NULL = use the old global env value (SHELLY_ENTRY_ID / SHELLY_EXIT_ID), only while ONE compound exists.
ALTER TABLE `gates` ADD COLUMN `relayEntryId` VARCHAR(191) NULL,
    ADD COLUMN `relayExitId` VARCHAR(191) NULL;
