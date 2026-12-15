-- Public profile preview (opt-in), phone numbers at registration (+ SMS verification later), admin action log.
-- Table names are PascalCase on purpose: MySQL on Linux is case-sensitive.

-- Phone codes (SMS), used only when SMS_ENABLED=true.
ALTER TABLE `Otp` MODIFY `purpose` ENUM('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'PHONE_VERIFICATION') NOT NULL;

-- Public preview: off for everyone until the member opts in.
ALTER TABLE `Profile` ADD COLUMN `showInPreview` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `previewConsentAt` DATETIME(3) NULL,
    ADD COLUMN `showPhotoToVisitors` BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX `Profile_showInPreview_status_gender_publishedAt_idx` ON `Profile`(`showInPreview`, `status`, `gender`, `publishedAt`);

ALTER TABLE `User` ADD COLUMN `phoneVerifiedAt` DATETIME(3) NULL,
    ADD COLUMN `isDemo` BOOLEAN NOT NULL DEFAULT false;

-- The seed's demo members are never shown to visitors in production.
UPDATE `User` SET `isDemo` = true WHERE `email` LIKE '%@example.test';

-- One account per phone number. Numbers saved before this rule may repeat: the oldest account keeps it,
-- later copies are cleared (those members are asked for a number again when SMS verification is switched on).
UPDATE `User` u
  JOIN `User` older ON older.`phone` = u.`phone`
    AND (older.`createdAt` < u.`createdAt` OR (older.`createdAt` = u.`createdAt` AND older.`id` < u.`id`))
  SET u.`phone` = NULL;
CREATE UNIQUE INDEX `User_phone_key` ON `User`(`phone`);

-- Admin action log.
CREATE TABLE `AdminAction` (
    `id` VARCHAR(191) NOT NULL,
    `adminId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(40) NOT NULL,
    `targetUserId` VARCHAR(191) NULL,
    `targetLabel` VARCHAR(120) NULL,
    `detail` VARCHAR(1000) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AdminAction_createdAt_idx`(`createdAt`),
    INDEX `AdminAction_adminId_createdAt_idx`(`adminId`, `createdAt`),
    INDEX `AdminAction_targetUserId_createdAt_idx`(`targetUserId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `AdminAction` ADD CONSTRAINT `AdminAction_adminId_fkey` FOREIGN KEY (`adminId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `AdminAction` ADD CONSTRAINT `AdminAction_targetUserId_fkey` FOREIGN KEY (`targetUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
