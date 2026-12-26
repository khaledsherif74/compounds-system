-- OPTIONAL. Use ONLY if the Aiven user cannot create triggers (migration 20261119100000_audit_append_only fails).
-- Idea: the app connects with a user that can SELECT and INSERT on audit_logs but not UPDATE or DELETE.
-- Run as the Aiven admin user. Change the database name and the password first.
-- MySQL cannot take back part of a database-wide grant, so every table gets its own GRANT.
-- If you add a table to schema.prisma, add a GRANT line here (a test checks this file).
-- Then use this user in DATABASE_URL for the running app. Keep the admin user for `prisma migrate deploy` only.
-- The 5-year clean-up job (jobs/purgeAuditLogs.js) will fail with this user: run it by hand as admin.

CREATE USER 'compound_app'@'%' IDENTIFIED BY 'CHANGE_ME';

GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`users` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`gates` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`vehicles` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`access_logs` TO 'compound_app'@'%';
GRANT SELECT, INSERT ON `defaultdb`.`audit_logs` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`revoked_tokens` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`password_reset_tokens` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`sites` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`memberships` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`admin_site_access` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`machines` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`cameras` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`system_errors` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`units` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`tenancies` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`visitor_passes` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`site_role_rights` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`site_settings` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`system_settings` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`import_batches` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`site_custom_roles` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`banned_plates` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`backup_runs` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`owner_requests` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`household_members` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`notifications` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`news` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`maintenance_payments` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`machine_commands` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`lights` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`light_energy` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`owner_invites` TO 'compound_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `defaultdb`.`owner_signups` TO 'compound_app'@'%';
