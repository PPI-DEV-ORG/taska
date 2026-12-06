-- AlterTable: add customer type and replace unique name constraint with regular index
ALTER TABLE `Customer` DROP INDEX `Customer_name_key`;
ALTER TABLE `Customer` ADD COLUMN `type` ENUM('PERUSAHAAN', 'PERORANGAN') NOT NULL DEFAULT 'PERUSAHAAN';
CREATE INDEX `Customer_name_idx` ON `Customer`(`name`);
CREATE INDEX `Customer_type_idx` ON `Customer`(`type`);

-- CreateTable: CustomerContact (1-to-many contacts per Customer)
CREATE TABLE `CustomerContact` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `position` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `notes` VARCHAR(191) NULL,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('AKTIF', 'NONAKTIF') NOT NULL DEFAULT 'AKTIF',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CustomerContact_customerId_idx`(`customerId`),
    INDEX `CustomerContact_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CustomerContact` ADD CONSTRAINT `CustomerContact_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing Customer PIC data into CustomerContact (zero data loss)
INSERT INTO `CustomerContact` (`customerId`, `name`, `phone`, `email`, `isPrimary`, `status`, `createdAt`, `updatedAt`)
SELECT
    `id`,
    CASE
        WHEN `pic` IS NOT NULL AND TRIM(`pic`) <> '' AND TRIM(`pic`) <> '-' THEN TRIM(`pic`)
        ELSE `name`
    END,
    `phone`,
    `email`,
    true,
    `status`,
    `createdAt`,
    `updatedAt`
FROM `Customer`;
