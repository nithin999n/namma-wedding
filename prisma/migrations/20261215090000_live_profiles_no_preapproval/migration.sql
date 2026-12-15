-- No more pre-approval (client decision, 15 Dec 2026): profiles and photos go live as soon as the member
-- publishes them. The team monitors new profiles/photos and acts on member reports instead.
--
--   Profile.status  DRAFT / PENDING_REVIEW / APPROVED / REJECTED  →  DRAFT / LIVE / HIDDEN / BLOCKED
--   Photo.status    PENDING / APPROVED / REJECTED                 →  LIVE / REMOVED
--   Report.reason   new list: fake, abusive, already married, inappropriate photo, other
--
-- Hand-written (not `migrate dev`): table names must stay PascalCase for Linux MySQL, and columns are
-- renamed rather than dropped so no data is lost.

-- ─── Profile ────────────────────────────────────────────────────────────────

ALTER TABLE `Profile` DROP FOREIGN KEY `Profile_reviewedById_fkey`;
DROP INDEX `Profile_status_submittedAt_idx` ON `Profile`;

ALTER TABLE `Profile`
    RENAME COLUMN `rejectionReason` TO `hiddenReason`,
    RENAME COLUMN `submittedAt` TO `publishedAt`,
    RENAME COLUMN `reviewedAt` TO `moderatedAt`,
    RENAME COLUMN `reviewedById` TO `moderatedById`,
    RENAME INDEX `Profile_reviewedById_idx` TO `Profile_moderatedById_idx`;

-- Allow old and new values while the rows are moved over.
ALTER TABLE `Profile`
    MODIFY `status` ENUM('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'LIVE', 'HIDDEN', 'BLOCKED') NOT NULL DEFAULT 'DRAFT';

-- Approved profiles were already checked: they went live when they were approved.
UPDATE `Profile`
    SET `status` = 'LIVE', `publishedAt` = COALESCE(`moderatedAt`, `publishedAt`, `createdAt`)
    WHERE `status` = 'APPROVED';

-- Profiles waiting for review go live now, dated now, so they show up in the admin's
-- "New profiles (last 7 days)" list for a spot-check.
UPDATE `Profile`
    SET `status` = 'LIVE', `publishedAt` = CURRENT_TIMESTAMP(3)
    WHERE `status` = 'PENDING_REVIEW';

-- Profiles sent back for changes were never live: the member fixes and publishes them again
-- (the new automatic checks run on save). The old reviewer note was already emailed to them.
UPDATE `Profile`
    SET `status` = 'DRAFT', `publishedAt` = NULL, `hiddenReason` = NULL
    WHERE `status` = 'REJECTED';

UPDATE `Profile` SET `publishedAt` = NULL, `hiddenReason` = NULL WHERE `status` = 'DRAFT';

ALTER TABLE `Profile`
    MODIFY `status` ENUM('DRAFT', 'LIVE', 'HIDDEN', 'BLOCKED') NOT NULL DEFAULT 'DRAFT';

CREATE INDEX `Profile_status_publishedAt_idx` ON `Profile`(`status`, `publishedAt`);

ALTER TABLE `Profile` ADD CONSTRAINT `Profile_moderatedById_fkey` FOREIGN KEY (`moderatedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── Photo ──────────────────────────────────────────────────────────────────

ALTER TABLE `Photo` DROP FOREIGN KEY `Photo_reviewedById_fkey`;

ALTER TABLE `Photo`
    RENAME COLUMN `rejectionReason` TO `removedReason`,
    RENAME COLUMN `reviewedAt` TO `removedAt`,
    RENAME COLUMN `reviewedById` TO `removedById`,
    RENAME INDEX `Photo_reviewedById_idx` TO `Photo_removedById_idx`;

ALTER TABLE `Photo`
    MODIFY `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'LIVE', 'REMOVED') NOT NULL DEFAULT 'LIVE';

-- Pending and approved photos are live. The removal columns held approval data, which no longer applies.
UPDATE `Photo`
    SET `status` = 'LIVE', `removedReason` = NULL, `removedAt` = NULL, `removedById` = NULL
    WHERE `status` IN ('PENDING', 'APPROVED');

-- Rejected photos stay hidden from others, with their reason, until the member deletes them.
UPDATE `Photo` SET `status` = 'REMOVED' WHERE `status` = 'REJECTED';

ALTER TABLE `Photo`
    MODIFY `status` ENUM('LIVE', 'REMOVED') NOT NULL DEFAULT 'LIVE';

ALTER TABLE `Photo` ADD CONSTRAINT `Photo_removedById_fkey` FOREIGN KEY (`removedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── Report ─────────────────────────────────────────────────────────────────

ALTER TABLE `Report`
    MODIFY `reason` ENUM('FAKE_PROFILE', 'INAPPROPRIATE_CONTENT', 'HARASSMENT', 'SCAM_OR_FRAUD', 'ALREADY_MARRIED', 'OTHER', 'ABUSIVE', 'INAPPROPRIATE_PHOTO') NOT NULL;

UPDATE `Report` SET `reason` = 'ABUSIVE' WHERE `reason` IN ('HARASSMENT', 'INAPPROPRIATE_CONTENT');
UPDATE `Report` SET `reason` = 'FAKE_PROFILE' WHERE `reason` = 'SCAM_OR_FRAUD';

ALTER TABLE `Report`
    MODIFY `reason` ENUM('FAKE_PROFILE', 'ABUSIVE', 'ALREADY_MARRIED', 'INAPPROPRIATE_PHOTO', 'OTHER') NOT NULL;

-- Counting reports per profile (auto-hide after reports from 3 different members).
CREATE INDEX `Report_reportedId_status_idx` ON `Report`(`reportedId`, `status`);
