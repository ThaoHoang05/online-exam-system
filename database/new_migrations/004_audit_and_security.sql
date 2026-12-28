-- 004_audit_and_security.sql
-- Table (10/10): audit_logs + deny-by-default RLS lockdown.
-- Fully compatible with INSERT statements in backend/auth.js.

-- 10. audit_logs (supports optional HMAC chain for tamper detection)
CREATE TABLE public.audit_logs (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    actor_user_id   uuid REFERENCES public.users(id) ON DELETE SET NULL,
    action          text NOT NULL,
    entity_type     text,
    entity_id       uuid,
    result          text NOT NULL CHECK (result IN ('SUCCESS', 'DENIED', 'FAILURE')),
    client_ip       inet,
    request_id      uuid,
    details         jsonb NOT NULL DEFAULT '{}'::jsonb,
    prev_hmac       bytea,
    row_hmac        bytea,
    CONSTRAINT audit_action_nonblank CHECK (length(btrim(action)) > 0)
);

CREATE INDEX audit_logs_time_idx ON public.audit_logs (occurred_at DESC, id DESC);
CREATE INDEX audit_logs_actor_time_idx ON public.audit_logs (actor_user_id, occurred_at DESC);
CREATE INDEX audit_logs_entity_time_idx ON public.audit_logs (entity_type, entity_id, occurred_at DESC);

-- Deny direct client access if Supabase Data API is enabled; only backend role accesses DB.
DO $$
DECLARE
    tbl record;
BEGIN
    FOR tbl IN
        SELECT schemaname, tablename
        FROM pg_tables
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', tbl.schemaname, tbl.tablename);
        EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC', tbl.schemaname, tbl.tablename);
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    END IF;
END $$;
