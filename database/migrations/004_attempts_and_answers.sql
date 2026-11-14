-- A READY exam attempt is a student's fixed exam form, prepared before the
-- room starts. ROOM_START activates it; it must never generate a replacement.

CREATE TABLE public.attempts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind                text NOT NULL CHECK (kind IN ('EXAM', 'PRACTICE')),
    room_id             uuid REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    user_id             uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    status              text NOT NULL CHECK (status IN ('READY', 'IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'CANCELLED')),
    blueprint_id        uuid REFERENCES public.exam_blueprints(id) ON DELETE RESTRICT,
    pass_score_snapshot numeric(5,2) CHECK (pass_score_snapshot IS NULL OR pass_score_snapshot BETWEEN 0 AND 10),
    created_at          timestamptz NOT NULL DEFAULT now(),
    started_at          timestamptz,
    ends_at             timestamptz,
    submitted_at        timestamptz,
    correct_count       smallint CHECK (correct_count IS NULL OR correct_count >= 0),
    total_count         smallint CHECK (total_count IS NULL OR total_count > 0),
    score               numeric(5,2) CHECK (score IS NULL OR score BETWEEN 0 AND 10),
    passed              boolean,
    result_released_at  timestamptz,
    practice_config     jsonb NOT NULL DEFAULT '{}'::jsonb,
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
    CONSTRAINT attempt_submit_consistency CHECK (
        submitted_at IS NULL OR status IN ('SUBMITTED', 'AUTO_SUBMITTED')
    ),
    CONSTRAINT attempt_counts_consistency CHECK (
        correct_count IS NULL OR total_count IS NULL OR correct_count <= total_count
    )
);

CREATE UNIQUE INDEX exam_attempt_once_per_student_uq
    ON public.attempts (room_id, user_id) WHERE kind = 'EXAM';
CREATE INDEX attempts_user_history_idx ON public.attempts (user_id, created_at DESC);
CREATE INDEX attempts_room_status_idx ON public.attempts (room_id, status) WHERE room_id IS NOT NULL;

CREATE TABLE public.attempt_questions (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id              uuid NOT NULL REFERENCES public.attempts(id) ON DELETE RESTRICT,
    position                smallint NOT NULL CHECK (position > 0),
    question_version_id     uuid NOT NULL REFERENCES public.question_versions(id) ON DELETE RESTRICT,
    question_type_snapshot  text NOT NULL
                            CHECK (question_type_snapshot IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'NUMERIC')),
    stem_snapshot           text NOT NULL,
    explanation_snapshot    text,
    points_snapshot         numeric(7,3) NOT NULL CHECK (points_snapshot > 0),
    generation_params       jsonb NOT NULL DEFAULT '{}'::jsonb,
    rendered_snapshot       jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT attempt_question_position_uq UNIQUE (attempt_id, position),
    CONSTRAINT attempt_question_id_attempt_uq UNIQUE (attempt_id, id),
    CONSTRAINT attempt_question_stem_nonblank CHECK (length(btrim(stem_snapshot)) > 0)
);

CREATE INDEX attempt_questions_version_idx ON public.attempt_questions (question_version_id);

CREATE TABLE public.attempt_options (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_question_id uuid NOT NULL REFERENCES public.attempt_questions(id) ON DELETE RESTRICT,
    source_option_id    uuid REFERENCES public.question_options(id) ON DELETE RESTRICT,
    position            smallint NOT NULL CHECK (position > 0),
    content_snapshot    text NOT NULL,
    CONSTRAINT attempt_option_position_uq UNIQUE (attempt_question_id, position),
    CONSTRAINT attempt_option_id_question_uq UNIQUE (attempt_question_id, id),
    CONSTRAINT attempt_option_content_nonblank CHECK (length(btrim(content_snapshot)) > 0)
);

CREATE INDEX attempt_options_question_idx ON public.attempt_options (attempt_question_id, position);

-- Kept outside the public schema so a Supabase Data API exposure of public
-- tables cannot accidentally expose answer keys. Backend still reads this table.
CREATE TABLE private.attempt_answer_keys (
    attempt_question_id uuid PRIMARY KEY REFERENCES public.attempt_questions(id) ON DELETE RESTRICT,
    answer_key          jsonb NOT NULL,
    scoring_spec        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT answer_key_nonempty CHECK (answer_key <> '{}'::jsonb AND answer_key <> 'null'::jsonb)
);

CREATE TABLE public.attempt_answers (
    attempt_question_id uuid PRIMARY KEY REFERENCES public.attempt_questions(id) ON DELETE RESTRICT,
    answer_value        jsonb NOT NULL,
    last_seq            bigint NOT NULL CHECK (last_seq > 0),
    confirmed_at        timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.answer_events (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id          uuid NOT NULL REFERENCES public.attempts(id) ON DELETE RESTRICT,
    attempt_question_id uuid NOT NULL,
    client_seq          bigint NOT NULL CHECK (client_seq > 0),
    answer_value        jsonb NOT NULL,
    received_at         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT answer_event_seq_once_uq UNIQUE (attempt_id, client_seq),
    CONSTRAINT answer_event_question_attempt_fk
        FOREIGN KEY (attempt_id, attempt_question_id)
        REFERENCES public.attempt_questions (attempt_id, id) ON DELETE RESTRICT
);

CREATE INDEX answer_events_question_timeline_idx
    ON public.answer_events (attempt_question_id, received_at DESC);

