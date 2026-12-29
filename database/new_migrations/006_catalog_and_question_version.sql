-- 006_catalog_and_question_version.sql
-- Bổ sung cho CV-20 (FR-09, FR-11):
--   1. Theo dõi phiên bản câu hỏi khi sửa câu đã dùng trong bài thi (version, replaces_id).
--   2. Chống trùng tên danh mục (không phân biệt hoa thường) trong cùng cấp cha.

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    ADD COLUMN IF NOT EXISTS replaces_id uuid REFERENCES public.questions(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS questions_replaces_idx
    ON public.questions (replaces_id) WHERE replaces_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS topics_root_name_ci_uq
    ON public.topics (lower(btrim(name)))
    WHERE parent_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS topics_child_name_ci_uq
    ON public.topics (parent_id, lower(btrim(name)))
    WHERE parent_id IS NOT NULL;
