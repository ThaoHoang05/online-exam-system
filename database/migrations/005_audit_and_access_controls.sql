-- Auditing and deny-by-default access for clients that might reach Supabase's
-- Data API. The application backend connects to PostgreSQL with server secrets.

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
    CONSTRAINT audit_action_nonblank CHECK (length(btrim(action)) > 0)
);

CREATE INDEX audit_logs_time_idx ON public.audit_logs (occurred_at DESC, id DESC);
CREATE INDEX audit_logs_actor_time_idx ON public.audit_logs (actor_user_id, occurred_at DESC);
CREATE INDEX audit_logs_entity_time_idx ON public.audit_logs (entity_type, entity_id, occurred_at DESC);

-- No policies are created: the Electron client must not access tables through
-- the Supabase Data API. A privileged backend role performs authorization.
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

    EXECUTE 'REVOKE ALL ON SCHEMA private FROM PUBLIC';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC';

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
        EXECUTE 'REVOKE ALL ON SCHEMA private FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
        EXECUTE 'REVOKE ALL ON SCHEMA private FROM authenticated';
    END IF;
END $$;

