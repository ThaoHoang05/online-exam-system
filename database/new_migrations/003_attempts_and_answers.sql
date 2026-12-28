-- 003_attempts_and_answers.sql
-- Tables (9/10): attempts, attempt_answers.
-- Keeps column names (kind, room_id, user_id, status, submitted_at) compatible
-- with backend/auth.js and backend/test/harness.js.

-- 8. attempts (both EXAM & PRACTICE; holds pre-generated fixed paper snapshot)
CREATE TABLE public.attempts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind                text NOT NULL CHECK (kind IN ('EXAM', 'PRACTICE')),
    room_id             uuid REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    topic_id            uuid REFERENCES public.topics(id) ON DELETE RESTRICT,
    user_id             uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    status              text NOT NULL
                        CHECK (status IN ('READY', 'IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'CANCELLED')),
    pass_score_snapshot numeric(5,2) CHECK (pass_score_snapshot IS NULL OR pass_score_snapshot BETWEEN 0 AND 10),
    -- SHA-256 fingerprint of sorted question ids + parameter values for uniqueness checks.
    paper_fingerprint   text,
    -- Resolved per-student variables from MSSV or seed, e.g. {"q-3":{"a":111,"p":26}}
    param_values        jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- Shuffled, rendered question list SENT to the student (NO correct answers inside).
    paper_questions     jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Backend-only answer keys for this specific paper (NEVER sent before release).
    grading_keys        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),
    started_at          timestamptz,
    ends_at             timestamptz,
    submitted_at        timestamptz,
    answered_count      smallint CHECK (answered_count IS NULL OR answered_count >= 0),
    correct_count       smallint CHECK (correct_count IS NULL OR correct_count >= 0),
    total_count         smallint CHECK (total_count IS NULL OR total_count > 0),
    score               numeric(5,2) CHECK (score IS NULL OR score BETWEEN 0 AND 10),
    passed              boolean,
    -- Optional AES-256-GCM sealed result columns for encrypted grading at rest.
    result_enc          bytea,
    result_iv           bytea,
    result_tag          bytea,
    key_version         smallint,
    CONSTRAINT attempt_room_kind_consistency CHECK (
        (kind = 'EXAM' AND room_id IS NOT NULL)
        OR (kind = 'PRACTICE' AND room_id IS NULL)
    ),
    CONSTRAINT exam_attempt_rostered_student_fk
        FOREIGN KEY (room_id, user_id)
        REFERENCES public.room_participants (room_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT attempt_start_deadline_consistency CHECK (
        ends_at IS NULL OR (started_at IS NOT NULL AND ends_at > started_at)
    ),
    CONSTRAINT attempt_counts_consistency CHECK (
        correct_count IS NULL OR total_count IS NULL OR correct_count <= total_count
    )
);

CREATE UNIQUE INDEX exam_attempt_once_per_student_uq
    ON public.attempts (room_id, user_id) WHERE kind = 'EXAM';
CREATE INDEX attempts_user_history_idx
    ON public.attempts (user_id, kind, created_at DESC);
CREATE INDEX attempts_room_status_idx
    ON public.attempts (room_id, status) WHERE room_id IS NOT NULL;
CREATE INDEX attempts_room_fingerprint_idx
    ON public.attempts (room_id, paper_fingerprint) WHERE paper_fingerprint IS NOT NULL;

-- 9. attempt_answers (1 compact row per attempt + question for fast concurrent saves)
CREATE TABLE public.attempt_answers (
    attempt_id      uuid NOT NULL REFERENCES public.attempts(id) ON DELETE RESTRICT,
    question_id     text NOT NULL,
    answer_value    jsonb,
    flagged         boolean NOT NULL DEFAULT false,
    last_seq        bigint NOT NULL CHECK (last_seq > 0),
    change_count    integer NOT NULL DEFAULT 1 CHECK (change_count >= 0),
    saved_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (attempt_id, question_id)
);

CREATE INDEX attempt_answers_attempt_idx ON public.attempt_answers (attempt_id, saved_at DESC);
