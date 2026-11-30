-- Selaraskan kolom role di Prisma schema dengan VARCHAR(64) untuk mendukung custom dynamic roles tanpa Prisma P2023
ALTER TABLE `User` MODIFY COLUMN `role` VARCHAR(64) NOT NULL DEFAULT 'SALES';
ALTER TABLE `Notification` MODIFY COLUMN `targetRole` VARCHAR(64) NULL;
ALTER TABLE `ApprovalStep` MODIFY COLUMN `approverRole` VARCHAR(64) NOT NULL;
