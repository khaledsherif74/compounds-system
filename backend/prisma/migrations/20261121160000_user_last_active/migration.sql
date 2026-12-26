-- CP10 (S7): last time a user made an authenticated request (Elhelb team page "Last active" / "Online now").

-- AlterTable
ALTER TABLE `users` ADD COLUMN `lastActiveAt` DATETIME(3) NULL;

