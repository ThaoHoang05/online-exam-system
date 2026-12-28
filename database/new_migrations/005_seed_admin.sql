-- 005_seed_admin.sql
-- Seeds the initial ADMIN account using psql 14+ environment variables.
-- Set ADMIN_LOGIN and ADMIN_PASSWORD before running this script.
\getenv admin_login ADMIN_LOGIN
\getenv admin_password ADMIN_PASSWORD

CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO public.users (login_name, display_name, password_hash, role, status)
VALUES (:'admin_login', 'Administrator', crypt(:'admin_password', gen_salt('bf', 12)), 'ADMIN', 'ACTIVE');
