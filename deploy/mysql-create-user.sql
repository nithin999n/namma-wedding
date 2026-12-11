-- Dedicated MySQL user for the app (never use root in .env).
-- deploy/create-database.sh runs this for you with a generated strong password.
-- To run it by hand instead: replace the password (32+ random characters, letters, digits and _),
-- then:  sudo mysql < deploy/mysql-create-user.sql
-- and put the same password in DATABASE_URL in /var/www/nammawedding/shared/.env:
--   DATABASE_URL="mysql://namma_app:<password>@localhost:3306/namma_wedding"

CREATE DATABASE IF NOT EXISTS namma_wedding
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'namma_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';
-- Re-running with a new password rotates it:
ALTER USER 'namma_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_A_STRONG_PASSWORD';

-- Only this database, only from this server. Enough for the app and for `prisma migrate deploy`;
-- no global privileges, no GRANT OPTION, no access to other databases.
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES,
      CREATE TEMPORARY TABLES, LOCK TABLES
  ON namma_wedding.* TO 'namma_app'@'localhost';

FLUSH PRIVILEGES;
