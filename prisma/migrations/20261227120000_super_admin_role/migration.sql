-- Super admin: an admin who also manages the admin team and can see and download every member's full data.
-- Table names are PascalCase on purpose: MySQL on Linux is case-sensitive.
ALTER TABLE `User` MODIFY `role` ENUM('USER', 'ADMIN', 'SUPER_ADMIN') NOT NULL DEFAULT 'USER';

-- Until now the only admins were the owner accounts made by the seed, with access to everything. They keep it.
UPDATE `User` SET `role` = 'SUPER_ADMIN' WHERE `role` = 'ADMIN';
