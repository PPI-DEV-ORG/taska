-- AlterTable
ALTER TABLE `User`
  ADD COLUMN `bankName` VARCHAR(191) NULL,
  ADD COLUMN `bankAccountNo` VARCHAR(191) NULL,
  ADD COLUMN `bankAccountName` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Task`
  ADD COLUMN `completionNote` TEXT NULL;
