-- 007_room_lifecycle_and_timers.sql
-- Bổ sung cho CV-22 (Quản lý phòng thi, nhóm đợt thi, lịch sử tạm dừng và đồng hồ thi phía server):
--   1. exam_rooms: batch_id, batch_index, paused_at, finished_at, closed_reason
--      (KHÔNG thêm closed_at / closed_by vì đã có sẵn ở 002_questions_and_rooms.sql).
--   2. room_pause_history (bảng #11): lưu lịch sử tạm dừng/tiếp tục + khóa không cho 2 lần pause mở cùng lúc.
--      Tự bật RLS và REVOKE ALL ngay trong file này (vì 004 chỉ chạy cho các bảng tồn tại trước đó).
--   3. attempts: snapshot thời lượng làm bài & đồng hồ khi tạm dừng.
--   4. room_participants: truy vết nguồn thêm thí sinh (MANUAL / EXCEL) và người thêm.
--   5. system_settings: bỏ giới hạn max_waiting_rooms, thêm min_room_gap_minutes & max_students_per_batch.

-- 1. exam_rooms
ALTER TABLE public.exam_rooms
    ADD COLUMN IF NOT EXISTS batch_id      uuid,
    ADD COLUMN IF NOT EXISTS batch_index   smallint,
    ADD COLUMN IF NOT EXISTS paused_at     timestamptz,
    ADD COLUMN IF NOT EXISTS finished_at   timestamptz,
    ADD COLUMN IF NOT EXISTS closed_reason text;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'exam_rooms_batch_index_range'
          AND conrelid = 'public.exam_rooms'::regclass
    ) THEN
        ALTER TABLE public.exam_rooms
            ADD CONSTRAINT exam_rooms_batch_index_range
            CHECK (batch_index IS NULL OR batch_index BETWEEN 1 AND 5);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'exam_rooms_schedule_window_chk'
          AND conrelid = 'public.exam_rooms'::regclass
    ) THEN
        ALTER TABLE public.exam_rooms
            ADD CONSTRAINT exam_rooms_schedule_window_chk
            CHECK (
                scheduled_start_at IS NULL
                OR scheduled_close_at IS NULL
                OR scheduled_close_at > scheduled_start_at
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS exam_rooms_batch_idx
    ON public.exam_rooms (batch_id, batch_index)
    WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS exam_rooms_active_schedule_idx
    ON public.exam_rooms (scheduled_start_at, scheduled_close_at)
    WHERE status IN ('WAITING', 'RUNNING', 'PAUSED');

-- 2. room_pause_history (Table #11)
CREATE TABLE IF NOT EXISTS public.room_pause_history (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id     uuid NOT NULL REFERENCES public.exam_rooms(id) ON DELETE RESTRICT,
    paused_at   timestamptz NOT NULL DEFAULT now(),
    resumed_at  timestamptz,
    paused_by   uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    resumed_by  uuid REFERENCES public.users(id) ON DELETE RESTRICT,
    reason      text,
    CONSTRAINT room_pause_resume_after_pause CHECK (
        resumed_at IS NULL OR resumed_at >= paused_at
    )
);

-- Bảo đảm mỗi phòng tối đa 1 khoảng tạm dừng đang mở (chưa tiếp tục) tại một thời điểm.
CREATE UNIQUE INDEX IF NOT EXISTS room_pause_history_one_open_uq
    ON public.room_pause_history (room_id)
    WHERE resumed_at IS NULL;

CREATE INDEX IF NOT EXISTS room_pause_history_room_time_idx
    ON public.room_pause_history (room_id, paused_at ASC);

-- Deny direct client access on new table (Supabase Data API lockdown, mirroring 004_audit_and_security.sql)
ALTER TABLE public.room_pause_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.room_pause_history FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE public.room_pause_history FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE public.room_pause_history FROM authenticated';
    END IF;
END $$;

-- 3. attempts (timer snapshot columns)
ALTER TABLE public.attempts
    ADD COLUMN IF NOT EXISTS duration_seconds_snapshot integer CHECK (duration_seconds_snapshot IS NULL OR duration_seconds_snapshot > 0),
    ADD COLUMN IF NOT EXISTS remaining_seconds         integer CHECK (remaining_seconds IS NULL OR remaining_seconds >= 0),
    ADD COLUMN IF NOT EXISTS last_timer_updated_at     timestamptz;

-- 4. room_participants (optional source tracking for MANUAL / EXCEL)
ALTER TABLE public.room_participants
    ADD COLUMN IF NOT EXISTS added_source text NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN IF NOT EXISTS added_by     uuid REFERENCES public.users(id) ON DELETE RESTRICT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'room_participants_added_source_chk'
          AND conrelid = 'public.room_participants'::regclass
    ) THEN
        ALTER TABLE public.room_participants
            ADD CONSTRAINT room_participants_added_source_chk
            CHECK (added_source IN ('MANUAL', 'EXCEL'));
    END IF;
END $$;

-- 5. system_settings (drop max_waiting_rooms; add min_room_gap_minutes & max_students_per_batch)
DELETE FROM public.system_settings
WHERE setting_key = 'max_waiting_rooms';

INSERT INTO public.system_settings (setting_key, setting_value, description)
VALUES
    ('min_room_gap_minutes', '30'::jsonb, 'Khoảng nghỉ tối thiểu giữa hai ca thi (phút)'),
    ('max_students_per_batch', '250'::jsonb, 'Số sinh viên tối đa trong một đợt xếp phòng (tối đa 5 phòng × 50 SV)')
ON CONFLICT (setting_key) DO NOTHING;
