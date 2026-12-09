-- Reusable exam plans, scheduled/waiting rooms, roster, and auditable clock changes.

CREATE TABLE public.exam_blueprints (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id            uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    name                text NOT NULL,
    description         text,
    question_count      smallint NOT NULL CHECK (question_count > 0),
    duration_seconds    integer NOT NULL CHECK (duration_seconds > 0),
    pass_score          numeric(5,2) NOT NULL DEFAULT 5 CHECK (pass_score BETWEEN 0 AND 10),
    is_active           boolean NOT NULL DEFAULT true,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT blueprint_name_nonblank CHECK (length(btrim(name)) > 0)
);

CREATE INDEX exam_blueprints_owner_active_idx ON public.exam_blueprints (owner_id, is_active, updated_at DESC);

CREATE TABLE public.exam_blueprint_rules (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    blueprint_id        uuid NOT NULL REFERENCES public.exam_blueprints(id) ON DELETE CASCADE,
    topic_id            uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
    difficulty_id       smallint NOT NULL REFERENCES public.difficulty_levels(id) ON DELETE RESTRICT,
    question_count      smallint NOT NULL CHECK (question_count > 0),
    CONSTRAINT blueprint_rule_bucket_uq UNIQUE (blueprint_id, topic_id, difficulty_id)
);

CREATE TABLE public.exam_rooms (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code               text NOT NULL UNIQUE,
    title                   text NOT NULL,
    owner_id                uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    blueprint_id            uuid REFERENCES public.exam_blueprints(id) ON DELETE RESTRICT,
    status                  text NOT NULL DEFAULT 'WAITING'
                            CHECK (status IN ('WAITING', 'RUNNING', 'PAUSED', 'FINISHED', 'CLOSED')),
    scheduled_start_at      timestamptz,
    started_at              timestamptz,
    ends_at                 timestamptz,
    finished_at             timestamptz,
    closed_at               timestamptz,
    closed_by               uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    max_participants        smallint NOT NULL DEFAULT 50 CHECK (max_participants BETWEEN 1 AND 50),
    duration_seconds        integer NOT NULL CHECK (duration_seconds > 0),
    pass_score              numeric(5,2) NOT NULL DEFAULT 5 CHECK (pass_score BETWEEN 0 AND 10),
    answer_key_release_at   timestamptz,
    -- Immutable copy of the room's effective exam configuration at creation time.
    config_snapshot         jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT room_code_nonblank CHECK (length(btrim(room_code)) > 0),
    CONSTRAINT room_title_nonblank CHECK (length(btrim(title)) > 0),
    CONSTRAINT room_deadline_after_start CHECK (ends_at IS NULL OR started_at IS NULL OR ends_at > started_at),
    CONSTRAINT room_finished_after_start CHECK (finished_at IS NULL OR started_at IS NOT NULL)
);

CREATE INDEX exam_rooms_owner_status_idx ON public.exam_rooms (owner_id, status, created_at DESC);
CREATE INDEX exam_rooms_status_schedule_idx ON public.exam_rooms (status, scheduled_start_at);

-- Frozen copy of the blueprint's selection buckets for this specific room.
CREATE TABLE public.exam_room_rules (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id             uuid NOT NULL REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    topic_id            uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
    difficulty_id       smallint NOT NULL REFERENCES public.difficulty_levels(id) ON DELETE RESTRICT,
    question_count      smallint NOT NULL CHECK (question_count > 0),
    CONSTRAINT exam_room_rule_bucket_uq UNIQUE (room_id, topic_id, difficulty_id)
);

CREATE TABLE public.room_participants (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id         uuid NOT NULL REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    status          text NOT NULL DEFAULT 'REGISTERED'
                    CHECK (status IN ('REGISTERED', 'JOINED', 'WITHDRAWN', 'DISQUALIFIED')),
    registered_at   timestamptz NOT NULL DEFAULT now(),
    joined_at       timestamptz,
    last_seen_at    timestamptz,
    CONSTRAINT room_participant_once_uq UNIQUE (room_id, user_id)
);

CREATE INDEX room_participants_user_idx ON public.room_participants (user_id, registered_at DESC);
CREATE INDEX room_participants_room_status_idx ON public.room_participants (room_id, status, registered_at);

-- Append-only timeline: the room row stores the current official ends_at; this
-- table explains how that deadline changed. Update both in one transaction.
CREATE TABLE public.room_time_events (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id             uuid NOT NULL REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    event_type          text NOT NULL CHECK (event_type IN ('PAUSE', 'RESUME', 'EXTEND', 'SERVER_RECOVERY')),
    occurred_at         timestamptz NOT NULL DEFAULT now(),
    old_ends_at         timestamptz,
    new_ends_at         timestamptz,
    duration_seconds    integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    actor_user_id       uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    reason              text,
    operation_id        uuid UNIQUE,
    details             jsonb NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT room_time_event_deadline_changed CHECK (
        event_type = 'PAUSE' OR old_ends_at IS DISTINCT FROM new_ends_at
        OR (event_type = 'RESUME' AND old_ends_at IS NULL AND new_ends_at IS NULL)
    )
);

CREATE INDEX room_time_events_timeline_idx ON public.room_time_events (room_id, occurred_at, id);

