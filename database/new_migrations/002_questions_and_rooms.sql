-- 002_questions_and_rooms.sql
-- Tables (7/10): questions, exam_rooms, room_participants.

-- 5. questions (supports separate EXAM/PRACTICE banks, dynamic A-H options,
--    rich content blocks, and optional MSSV-parameterized templates)
CREATE TABLE public.questions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id        uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
    author_id       uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    bank            text NOT NULL DEFAULT 'EXAM' CHECK (bank IN ('EXAM', 'PRACTICE')),
    difficulty      text NOT NULL DEFAULT 'MEDIUM' CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
    question_type   text NOT NULL DEFAULT 'SINGLE_CHOICE'
                    CHECK (question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'NUMERIC')),
    -- Array of content blocks: [{type:"text",value:"..."}, {type:"code",lang:"c",value:"..."}, {type:"image",...}]
    content_blocks  jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Dynamic options array (2..8+ items): [{id:"o1", content:[...]}] (label A/B/C... assigned on shuffle)
    options         jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Backend-only answer key: {"optionIds":["o1"]} or {"value":62,"tolerance":0}
    answer_key      jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- Optional parameterized template spec (MSSV-based or seed-based).
    -- Example: {"mode":"MSSV","vars":{"a":{"source":"mssv_last2","mod":200,"add":10},"p":{"source":"mssv_digit_sum","min":22,"max":29}},"answer_expr":"2^(32-p)-2","tolerance":0}
    param_spec      jsonb NOT NULL DEFAULT '{}'::jsonb,
    explanation     text,
    points          numeric(7,3) NOT NULL DEFAULT 1 CHECK (points > 0),
    visibility      text NOT NULL DEFAULT 'VISIBLE' CHECK (visibility IN ('VISIBLE', 'HIDDEN')),
    used_in_exam    boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX questions_bank_filter_idx
    ON public.questions (bank, topic_id, difficulty, visibility);
CREATE INDEX questions_author_idx
    ON public.questions (author_id, bank, visibility);

-- 6. exam_rooms (matrix_config stored inline; compatible with harness.js inserts)
CREATE TABLE public.exam_rooms (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code           text NOT NULL UNIQUE,
    title               text NOT NULL,
    owner_id            uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    subject_id          uuid REFERENCES public.topics(id) ON DELETE RESTRICT,
    status              text NOT NULL DEFAULT 'WAITING'
                        CHECK (status IN ('WAITING', 'RUNNING', 'PAUSED', 'FINISHED', 'CLOSED')),
    scheduled_start_at  timestamptz,
    scheduled_close_at  timestamptz,
    started_at          timestamptz,
    ends_at             timestamptz,
    closed_at           timestamptz,
    closed_by           uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    duration_seconds    integer NOT NULL CHECK (duration_seconds > 0),
    extra_seconds       integer NOT NULL DEFAULT 0 CHECK (extra_seconds >= 0),
    draw_lead_minutes   smallint NOT NULL DEFAULT 10 CHECK (draw_lead_minutes BETWEEN 5 AND 15),
    shuffle_questions   boolean NOT NULL DEFAULT true,
    allow_review        boolean NOT NULL DEFAULT true,
    max_participants    smallint NOT NULL DEFAULT 50 CHECK (max_participants BETWEEN 1 AND 50),
    question_count      smallint NOT NULL DEFAULT 0 CHECK (question_count >= 0),
    pass_score          numeric(5,2) NOT NULL DEFAULT 5.0 CHECK (pass_score BETWEEN 0 AND 10),
    -- Array of {topicId, easy, medium, hard}
    matrix_config       jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT room_code_nonblank CHECK (length(btrim(room_code)) > 0),
    CONSTRAINT room_title_nonblank CHECK (length(btrim(title)) > 0),
    CONSTRAINT room_deadline_after_start CHECK (ends_at IS NULL OR started_at IS NULL OR ends_at > started_at)
);

CREATE INDEX exam_rooms_owner_status_idx ON public.exam_rooms (owner_id, status, scheduled_start_at);
CREATE INDEX exam_rooms_status_schedule_idx ON public.exam_rooms (status, scheduled_start_at);

-- 7. room_participants (lecturer-imported roster from Excel: Tên | MSSV | Email)
CREATE TABLE public.room_participants (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id         uuid NOT NULL REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    status          text NOT NULL DEFAULT 'REGISTERED'
                    CHECK (status IN ('REGISTERED', 'JOINED', 'KICKED')),
    extra_seconds   integer NOT NULL DEFAULT 0 CHECK (extra_seconds >= 0),
    registered_at   timestamptz NOT NULL DEFAULT now(),
    joined_at       timestamptz,
    last_seen_at    timestamptz,
    CONSTRAINT room_participant_once_uq UNIQUE (room_id, user_id)
);

CREATE INDEX room_participants_user_idx ON public.room_participants (user_id, registered_at DESC);
CREATE INDEX room_participants_room_status_idx ON public.room_participants (room_id, status);
