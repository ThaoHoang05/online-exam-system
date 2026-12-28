-- Temporary lockout after wrong passwords, and forced password change on first login.
-- locked_until is set by the backend; status = 'LOCKED' is set by an admin.

ALTER TABLE public.users
    ADD COLUMN failed_login_count   smallint NOT NULL DEFAULT 0,
    ADD COLUMN first_failed_at      timestamptz,
    ADD COLUMN locked_until         timestamptz,
    ADD COLUMN must_change_password boolean NOT NULL DEFAULT false,
    ADD COLUMN password_changed_at  timestamptz;
