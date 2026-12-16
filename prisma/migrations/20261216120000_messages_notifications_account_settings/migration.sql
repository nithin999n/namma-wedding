-- Messages, blocks, notifications (bell + email settings), who viewed my profile, membership reminders,
-- plan perks (free contact views when a member's plan lets matches contact them) and account settings.
-- Table names are PascalCase on purpose: MySQL on Linux is case-sensitive.


-- AlterTable
ALTER TABLE `ContactView` MODIFY `subscriptionId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Otp` MODIFY `purpose` ENUM('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'PHONE_VERIFICATION', 'EMAIL_CHANGE') NOT NULL;

-- AlterTable
ALTER TABLE `Profile` ADD COLUMN `pausedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Report` ADD COLUMN `messageId` VARCHAR(191) NULL,
    ADD COLUMN `messageText` VARCHAR(1000) NULL,
    MODIFY `reason` ENUM('FAKE_PROFILE', 'ABUSIVE', 'ALREADY_MARRIED', 'INAPPROPRIATE_PHOTO', 'SCAM', 'OTHER') NOT NULL;

-- AlterTable
ALTER TABLE `Subscription` ADD COLUMN `expiredNoticeAt` DATETIME(3) NULL,
    ADD COLUMN `reminderSentAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `User` ADD COLUMN `emailInterestAccepted` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `emailInterestReceived` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `emailMembership` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `emailNewMessage` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `emailProfileViewed` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `lastVisitEmailAt` DATETIME(3) NULL,
    ADD COLUMN `pendingEmail` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `Conversation` (
    `id` VARCHAR(191) NOT NULL,
    `userAId` VARCHAR(191) NOT NULL,
    `userBId` VARCHAR(191) NOT NULL,
    `startedById` VARCHAR(191) NOT NULL,
    `lastMessageAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `aLastReadAt` DATETIME(3) NULL,
    `bLastReadAt` DATETIME(3) NULL,
    `aUnread` INTEGER NOT NULL DEFAULT 0,
    `bUnread` INTEGER NOT NULL DEFAULT 0,
    `aEmailedAt` DATETIME(3) NULL,
    `bEmailedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Conversation_userAId_lastMessageAt_idx`(`userAId`, `lastMessageAt`),
    INDEX `Conversation_userBId_lastMessageAt_idx`(`userBId`, `lastMessageAt`),
    UNIQUE INDEX `Conversation_userAId_userBId_key`(`userAId`, `userBId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Message` (
    `id` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NOT NULL,
    `senderId` VARCHAR(191) NOT NULL,
    `body` VARCHAR(1000) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Message_conversationId_createdAt_idx`(`conversationId`, `createdAt`),
    INDEX `Message_senderId_createdAt_idx`(`senderId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserBlock` (
    `id` VARCHAR(191) NOT NULL,
    `blockerId` VARCHAR(191) NOT NULL,
    `blockedId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `UserBlock_blockedId_idx`(`blockedId`),
    UNIQUE INDEX `UserBlock_blockerId_blockedId_key`(`blockerId`, `blockedId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `type` ENUM('INTEREST_RECEIVED', 'INTEREST_ACCEPTED', 'NEW_MESSAGE', 'PROFILE_VIEWED', 'MEMBERSHIP_EXPIRING', 'MEMBERSHIP_EXPIRED') NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` VARCHAR(300) NULL,
    `link` VARCHAR(200) NOT NULL,
    `dedupeKey` VARCHAR(120) NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Notification_userId_createdAt_idx`(`userId`, `createdAt`),
    INDEX `Notification_userId_readAt_idx`(`userId`, `readAt`),
    INDEX `Notification_userId_dedupeKey_idx`(`userId`, `dedupeKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProfileVisit` (
    `id` VARCHAR(191) NOT NULL,
    `viewerId` VARCHAR(191) NOT NULL,
    `viewedId` VARCHAR(191) NOT NULL,
    `visits` INTEGER NOT NULL DEFAULT 1,
    `firstViewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastViewedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProfileVisit_viewedId_lastViewedAt_idx`(`viewedId`, `lastViewedAt`),
    UNIQUE INDEX `ProfileVisit_viewerId_viewedId_key`(`viewerId`, `viewedId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Report_messageId_idx` ON `Report`(`messageId`);

-- AddForeignKey
ALTER TABLE `Report` ADD CONSTRAINT `Report_messageId_fkey` FOREIGN KEY (`messageId`) REFERENCES `Message`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_userAId_fkey` FOREIGN KEY (`userAId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_userBId_fkey` FOREIGN KEY (`userBId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Message` ADD CONSTRAINT `Message_conversationId_fkey` FOREIGN KEY (`conversationId`) REFERENCES `Conversation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Message` ADD CONSTRAINT `Message_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserBlock` ADD CONSTRAINT `UserBlock_blockerId_fkey` FOREIGN KEY (`blockerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserBlock` ADD CONSTRAINT `UserBlock_blockedId_fkey` FOREIGN KEY (`blockedId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfileVisit` ADD CONSTRAINT `ProfileVisit_viewerId_fkey` FOREIGN KEY (`viewerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfileVisit` ADD CONSTRAINT `ProfileVisit_viewedId_fkey` FOREIGN KEY (`viewedId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

