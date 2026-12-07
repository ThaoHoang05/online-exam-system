-- Shared question bank. Used question versions remain immutable and are never
-- deleted; edits create a new version and move questions.current_version_id.

CREATE TABLE public.questions (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id           uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    current_version_id  uuid,
    visibility          text NOT NULL DEFAULT 'VISIBLE' CHECK (visibility IN ('VISIBLE', 'HIDDEN', 'ARCHIVED')),
    hidden_by           uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    hidden_at           timestamptz,
    hide_reason         text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX questions_author_visibility_idx ON public.questions (author_id, visibility);
CREATE INDEX questions_visibility_updated_idx ON public.questions (visibility, updated_at DESC);

CREATE TABLE public.question_versions (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id         uuid NOT NULL REFERENCES public.questions(id) ON DELETE RESTRICT,
    version_no          integer NOT NULL CHECK (version_no > 0),
    question_type       text NOT NULL DEFAULT 'SINGLE_CHOICE'
                        CHECK (question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'NUMERIC')),
    stem                text NOT NULL,
    explanation         text,
    topic_id            uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
    difficulty_id       smallint NOT NULL REFERENCES public.difficulty_levels(id) ON DELETE RESTRICT,
    points              numeric(7,3) NOT NULL DEFAULT 1 CHECK (points > 0),
    -- Declarative, versioned generator configuration. Never execute arbitrary SQL from this JSON.
    generator_key       text,
    generator_version   text,
    generation_spec     jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by          uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    created_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT question_version_no_uq UNIQUE (question_id, version_no),
    CONSTRAINT question_version_owner_uq UNIQUE (question_id, id),
    CONSTRAINT question_version_stem_nonblank CHECK (length(btrim(stem)) > 0),
    CONSTRAINT generator_metadata_pair CHECK (
        (generator_key IS NULL AND generator_version IS NULL)
        OR (generator_key IS NOT NULL AND generator_version IS NOT NULL)
    )
);

ALTER TABLE public.questions
    ADD CONSTRAINT questions_current_version_belongs_to_question_fk
    FOREIGN KEY (id, current_version_id)
    REFERENCES public.question_versions (question_id, id)
    ON DELETE RESTRICT;

CREATE INDEX question_versions_topic_difficulty_idx
    ON public.question_versions (topic_id, difficulty_id, question_id, version_no DESC);
CREATE INDEX question_versions_question_idx ON public.question_versions (question_id, version_no DESC);

CREATE TABLE public.question_options (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_version_id uuid NOT NULL REFERENCES public.question_versions(id) ON DELETE RESTRICT,
    position            smallint NOT NULL CHECK (position > 0),
    content             text NOT NULL,
    is_correct          boolean NOT NULL DEFAULT false,
    CONSTRAINT question_option_position_uq UNIQUE (question_version_id, position),
    CONSTRAINT question_option_id_version_uq UNIQUE (question_version_id, id),
    CONSTRAINT question_option_content_nonblank CHECK (length(btrim(content)) > 0)
);

CREATE INDEX question_options_version_idx ON public.question_options (question_version_id, position);

