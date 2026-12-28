-- Tạo role và database cho dự án trên PostgreSQL cài trên máy. Chạy một lần, bằng tài khoản postgres:
--   Linux:    sudo -u postgres psql < database/create.sql
--   Windows:  psql -U postgres -f database/create.sql
-- Role "exam" không phải superuser, chỉ sở hữu database "exam".
-- Chạy lại không mất dữ liệu, chỉ đặt lại mật khẩu của role.
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE exam LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'exam') \gexec
\echo Nhap mat khau cho role exam (dung mat khau trong DATABASE_URL):
\password exam

SELECT 'CREATE DATABASE exam OWNER exam' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'exam') \gexec
