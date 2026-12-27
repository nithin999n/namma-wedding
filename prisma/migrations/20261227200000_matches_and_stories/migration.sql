-- AlterTable
ALTER TABLE `Notification` MODIFY `type` ENUM('INTEREST_RECEIVED', 'INTEREST_ACCEPTED', 'NEW_MESSAGE', 'PROFILE_VIEWED', 'MEMBERSHIP_EXPIRING', 'MEMBERSHIP_EXPIRED', 'ADMIN_REPORT', 'ADMIN_AUTO_HIDDEN', 'ADMIN_NEW_MEMBER', 'ADMIN_PAYMENT', 'ADMIN_PAYMENT_FAILED', 'ADMIN_NEW_DEVICE', 'ADMIN_NEW_MATCH', 'ADMIN_ENGAGED', 'ADMIN_STORY', 'MATCH_UPDATE') NOT NULL;

-- CreateTable
CREATE TABLE `MemberMatch` (
    `id` VARCHAR(191) NOT NULL,
    `interestId` VARCHAR(191) NOT NULL,
    `senderId` VARCHAR(191) NOT NULL,
    `receiverId` VARCHAR(191) NOT NULL,
    `status` ENUM('NEW', 'TALKING', 'FAMILIES_MET', 'ENGAGED', 'MARRIED', 'NOT_PROCEEDING') NOT NULL DEFAULT 'NEW',
    `acceptedAt` DATETIME(3) NOT NULL,
    `senderConfirmedAt` DATETIME(3) NULL,
    `receiverConfirmedAt` DATETIME(3) NULL,
    `endedAt` DATETIME(3) NULL,
    `endedReason` ENUM('BLOCKED', 'ACCOUNT_DELETED') NULL,
    `summaryAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `MemberMatch_interestId_key`(`interestId`),
    INDEX `MemberMatch_acceptedAt_idx`(`acceptedAt`),
    INDEX `MemberMatch_status_acceptedAt_idx`(`status`, `acceptedAt`),
    INDEX `MemberMatch_senderId_idx`(`senderId`),
    INDEX `MemberMatch_receiverId_idx`(`receiverId`),
    INDEX `MemberMatch_summaryAt_idx`(`summaryAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MatchEvent` (
    `id` VARCHAR(191) NOT NULL,
    `matchId` VARCHAR(191) NOT NULL,
    `fromStatus` ENUM('NEW', 'TALKING', 'FAMILIES_MET', 'ENGAGED', 'MARRIED', 'NOT_PROCEEDING') NULL,
    `toStatus` ENUM('NEW', 'TALKING', 'FAMILIES_MET', 'ENGAGED', 'MARRIED', 'NOT_PROCEEDING') NULL,
    `detail` VARCHAR(300) NULL,
    `adminId` VARCHAR(191) NULL,
    `adminEmail` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MatchEvent_matchId_createdAt_idx`(`matchId`, `createdAt`),
    INDEX `MatchEvent_adminId_idx`(`adminId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MatchNote` (
    `id` VARCHAR(191) NOT NULL,
    `matchId` VARCHAR(191) NOT NULL,
    `adminId` VARCHAR(191) NOT NULL,
    `body` VARCHAR(2000) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MatchNote_matchId_createdAt_idx`(`matchId`, `createdAt`),
    INDEX `MatchNote_adminId_idx`(`adminId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SuccessStory` (
    `id` VARCHAR(191) NOT NULL,
    `matchId` VARCHAR(191) NOT NULL,
    `body` VARCHAR(2000) NOT NULL,
    `photoKey` VARCHAR(120) NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `rejectedReason` VARCHAR(500) NULL,
    `submittedById` VARCHAR(191) NULL,
    `senderConsentAt` DATETIME(3) NULL,
    `receiverConsentAt` DATETIME(3) NULL,
    `reviewedById` VARCHAR(191) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SuccessStory_matchId_key`(`matchId`),
    INDEX `SuccessStory_status_reviewedAt_idx`(`status`, `reviewedAt`),
    INDEX `SuccessStory_submittedById_idx`(`submittedById`),
    INDEX `SuccessStory_reviewedById_idx`(`reviewedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MemberMatch` ADD CONSTRAINT `MemberMatch_interestId_fkey` FOREIGN KEY (`interestId`) REFERENCES `Interest`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MemberMatch` ADD CONSTRAINT `MemberMatch_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MemberMatch` ADD CONSTRAINT `MemberMatch_receiverId_fkey` FOREIGN KEY (`receiverId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MatchEvent` ADD CONSTRAINT `MatchEvent_matchId_fkey` FOREIGN KEY (`matchId`) REFERENCES `MemberMatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MatchEvent` ADD CONSTRAINT `MatchEvent_adminId_fkey` FOREIGN KEY (`adminId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MatchNote` ADD CONSTRAINT `MatchNote_matchId_fkey` FOREIGN KEY (`matchId`) REFERENCES `MemberMatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MatchNote` ADD CONSTRAINT `MatchNote_adminId_fkey` FOREIGN KEY (`adminId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SuccessStory` ADD CONSTRAINT `SuccessStory_matchId_fkey` FOREIGN KEY (`matchId`) REFERENCES `MemberMatch`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SuccessStory` ADD CONSTRAINT `SuccessStory_submittedById_fkey` FOREIGN KEY (`submittedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SuccessStory` ADD CONSTRAINT `SuccessStory_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Existing accepted interests become matches (no bell entry, not in the first summary email). The id is derived
-- from the interest's id. Ended straight away when an account is deleted or one member has blocked the other.
INSERT INTO `MemberMatch` (`id`, `interestId`, `senderId`, `receiverId`, `status`, `acceptedAt`, `endedAt`, `endedReason`, `summaryAt`, `createdAt`, `updatedAt`)
SELECT
  CONCAT('m', SUBSTRING(MD5(i.`id`), 1, 24)), i.`id`, i.`senderId`, i.`receiverId`, 'NEW',
  COALESCE(i.`respondedAt`, i.`updatedAt`),
  CASE
    WHEN s.`status` = 'DELETED' OR r.`status` = 'DELETED' THEN COALESCE(s.`deletedAt`, r.`deletedAt`, CURRENT_TIMESTAMP(3))
    WHEN b.`since` IS NOT NULL THEN b.`since`
    ELSE NULL
  END,
  CASE
    WHEN s.`status` = 'DELETED' OR r.`status` = 'DELETED' THEN 'ACCOUNT_DELETED'
    WHEN b.`since` IS NOT NULL THEN 'BLOCKED'
    ELSE NULL
  END,
  COALESCE(i.`respondedAt`, i.`updatedAt`), CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `Interest` i
JOIN `User` s ON s.`id` = i.`senderId`
JOIN `User` r ON r.`id` = i.`receiverId`
LEFT JOIN (
  SELECT LEAST(`blockerId`, `blockedId`) AS a, GREATEST(`blockerId`, `blockedId`) AS z, MIN(`createdAt`) AS `since`
  FROM `UserBlock` GROUP BY LEAST(`blockerId`, `blockedId`), GREATEST(`blockerId`, `blockedId`)
) b ON b.a = LEAST(i.`senderId`, i.`receiverId`) AND b.z = GREATEST(i.`senderId`, i.`receiverId`)
WHERE i.`status` = 'ACCEPTED';
