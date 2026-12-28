-- 000_drop_old_schema.sql
-- Drops the previous 21-table schema cleanly before recreating the streamlined
-- 10-table ChiiExam schema. WARNING: Destructive — back up data first.

BEGIN;

-- Old schema: attempts & answers
DROP TABLE IF EXISTS public.answer_events CASCADE;
DROP TABLE IF EXISTS public.attempt_answers CASCADE;
DROP TABLE IF EXISTS private.attempt_answer_keys CASCADE;
DROP TABLE IF EXISTS public.attempt_options CASCADE;
DROP TABLE IF EXISTS public.attempt_questions CASCADE;
DROP TABLE IF EXISTS public.attempts CASCADE;

-- Old schema: rooms & blueprints
DROP TABLE IF EXISTS public.room_time_events CASCADE;
DROP TABLE IF EXISTS public.room_participants CASCADE;
DROP TABLE IF EXISTS public.exam_room_rules CASCADE;
DROP TABLE IF EXISTS public.exam_rooms CASCADE;
DROP TABLE IF EXISTS public.exam_blueprint_rules CASCADE;
DROP TABLE IF EXISTS public.exam_blueprints CASCADE;

-- Old schema: question bank
DROP TABLE IF EXISTS public.question_options CASCADE;
DROP TABLE IF EXISTS public.question_versions CASCADE;
DROP TABLE IF EXISTS public.questions CASCADE;

-- Old schema: identity, catalog, settings, audit
DROP TABLE IF EXISTS public.audit_logs CASCADE;
DROP TABLE IF EXISTS public.system_settings CASCADE;
DROP TABLE IF EXISTS public.difficulty_levels CASCADE;
DROP TABLE IF EXISTS public.topics CASCADE;
DROP TABLE IF EXISTS public.user_sessions CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;

DROP SCHEMA IF EXISTS private CASCADE;

COMMIT;
