-- Marks orders paid through a test gateway (the mock, or PayU in test mode), so they are never
-- mistaken for real revenue after switching to live keys.
ALTER TABLE `Order` ADD COLUMN `isTest` BOOLEAN NOT NULL DEFAULT false;

-- Every earlier order went through the mock gateway.
UPDATE `Order` SET `isTest` = true WHERE `provider` = 'mock';
