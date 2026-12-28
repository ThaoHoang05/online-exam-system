-- 001_identity_and_catalog.sql
-- Tables (4/10): users, user_sessions, topics, system_settings.
-- Keeps 100% column compatibility with backend/auth.js (including 007_auth columns).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. users
CREATE TABLE public.users (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    login_name           text NOT NULL,
    email                text,
    student_no           text,
    display_name         text NOT NULL,
    password_hash        text NOT NULL,
    role                 text NOT NULL CHECK (role IN ('ADMIN', 'TEACHER', 'STUDENT')),
    -- PENDING is used for newly registered lecturers waiting for Admin approval.
    status               text NOT NULL DEFAULT 'ACTIVE'
                         CHECK (status IN ('ACTIVE', 'PENDING', 'LOCKED', 'DISABLED')),
    failed_login_count   smallint NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
    first_failed_at      timestamptz,
    locked_until         timestamptz,
    must_change_password boolean NOT NULL DEFAULT false,
    password_changed_at  timestamptz,
    created_by           uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    locked_at            timestamptz,
    CONSTRAINT users_login_name_nonblank CHECK (length(btrim(login_name)) > 0),
    CONSTRAINT users_display_name_nonblank CHECK (length(btrim(display_name)) > 0),
    CONSTRAINT users_student_no_nonblank CHECK (student_no IS NULL OR length(btrim(student_no)) > 0)
);

CREATE UNIQUE INDEX users_login_name_ci_uq ON public.users (lower(login_name));
CREATE UNIQUE INDEX users_email_ci_uq ON public.users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX users_student_no_uq ON public.users (student_no) WHERE student_no IS NOT NULL;
CREATE INDEX users_role_status_idx ON public.users (role, status);

-- 2. user_sessions (single unrevoked session per user)
CREATE TABLE public.user_sessions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    token_hash      bytea NOT NULL UNIQUE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    expires_at      timestamptz NOT NULL,
    revoked_at      timestamptz,
    revoke_reason   text,
    client_ip       inet,
    CONSTRAINT sessions_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX user_sessions_one_unrevoked_per_user_uq
    ON public.user_sessions (user_id) WHERE revoked_at IS NULL;
CREATE INDEX user_sessions_user_expiry_idx
    ON public.user_sessions (user_id, expires_at DESC);

-- 3. topics (3-level tree: SUBJECT -> CHAPTER -> TOPIC)
CREATE TABLE public.topics (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind            text NOT NULL DEFAULT 'TOPIC'
                    CHECK (kind IN ('SUBJECT', 'CHAPTER', 'TOPIC')),
    code            text UNIQUE,
    name            text NOT NULL,
    description     text,
    parent_id       uuid REFERENCES public.topics(id) ON DELETE RESTRICT,
    sort_order      smallint NOT NULL DEFAULT 0,
    is_active       boolean NOT NULL DEFAULT true,
    created_by      uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT topics_name_nonblank CHECK (length(btrim(name)) > 0)
);

CREATE INDEX topics_parent_sort_idx ON public.topics (parent_id, sort_order, name);
CREATE INDEX topics_kind_active_idx ON public.topics (kind, is_active);

-- 4. system_settings (Admin configuration & crypto key metadata)
CREATE TABLE public.system_settings (
    setting_key     text PRIMARY KEY,
    setting_value   jsonb NOT NULL,
    description     text,
    updated_by      uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT system_setting_key_nonblank CHECK (length(btrim(setting_key)) > 0)
);

INSERT INTO public.system_settings (setting_key, setting_value, description)
VALUES
    ('max_running_rooms', '5'::jsonb, 'Số phòng thi RUNNING tối đa trên toàn hệ thống'),
    ('max_waiting_rooms', '10'::jsonb, 'Số phòng WAITING tối đa'),
    ('max_students_per_room', '50'::jsonb, 'Sức chứa tối đa mỗi phòng thi'),
    ('default_pass_score', '5.0'::jsonb, 'Điểm đạt mặc định trên thang 10'),
    ('practice_enabled', 'true'::jsonb, 'Bật/tắt chế độ luyện tập cho sinh viên'),
    ('network_incident_pct', '30'::jsonb, 'Ngưỡng % thí sinh offline trong 30s để cảnh báo sự cố mạng'),
    ('session_idle_minutes', '30'::jsonb, 'Thời hạn phiên không hoạt động (phút)');
