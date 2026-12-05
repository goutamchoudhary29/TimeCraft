-- Track whether a customer account has a user-chosen local password
-- Existing password-registered accounts default to TRUE; new Google-only sign-ins start as FALSE.
ALTER TABLE users
    ADD COLUMN password_set BOOLEAN NOT NULL DEFAULT TRUE;
