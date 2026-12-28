-- First ADMIN account. Needs psql 14+ with ADMIN_LOGIN and ADMIN_PASSWORD in its
-- environment; if either is missing the statement fails instead of seeding a blank.
\getenv admin_login ADMIN_LOGIN
\getenv admin_password ADMIN_PASSWORD

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- gen_salt('bf') produces a standard bcrypt hash, readable by Node bcrypt libraries.
INSERT INTO public.users (login_name, display_name, password_hash, role)
VALUES (:'admin_login', 'Administrator', crypt(:'admin_password', gen_salt('bf', 12)), 'ADMIN');
