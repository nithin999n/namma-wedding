-- Plan: replace the "Most popular" flag with a free-text badge ("Recommended", "Most features")
-- and add plan capability flags (enforced server-side as each feature ships).
-- Table name is `Plan` (case matters on the Linux production server).

-- AlterTable
ALTER TABLE `Plan` DROP COLUMN `isPopular`,
    ADD COLUMN `badge` VARCHAR(30) NULL,
    ADD COLUMN `highlightProfile` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `letMatchesContact` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `privateBrowsing` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `unlimitedForAccepted` BOOLEAN NOT NULL DEFAULT false;
