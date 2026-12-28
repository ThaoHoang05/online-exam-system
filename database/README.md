# PostgreSQL schema migrations

These migrations define the first database schema for the online exam system.
They run on a local PostgreSQL 17 in Docker (`docker-compose.yml` at the repo root).

## Start the database

From the repo root:

```bash
cp .env.example .env          # then change the passwords
docker compose up -d --wait   # first run applies migrations/*.sql in filename order
docker compose exec postgres psql -U exam -d exam -c "SELECT login_name, role FROM users"
```

`006_seed_admin.sql` creates the first ADMIN from `ADMIN_LOGIN` and
`ADMIN_PASSWORD`. The password is stored as a bcrypt hash. Changing these
variables later does not change the existing account.

The backend connects with `DATABASE_URL`. Never expose it to the Electron
renderer, frontend bundle, or source control.

## Add or change a migration

Postgres runs the files only when the data volume is empty. For a new file on a
database that already has data, apply that one file (keep the data):

```bash
docker compose exec postgres psql -U exam -d exam -v ON_ERROR_STOP=1 --single-transaction -f /docker-entrypoint-initdb.d/007_example.sql
```

If the first start failed halfway, or to start over, **delete all data** and run again:

```bash
docker compose down -v && docker compose up -d --wait
```

## Model notes

- A question is a stable identity; edits create immutable `question_versions`.
  Used versions and their options are retained for historical attempts.
- `exam_blueprints` describe question selection rules. `exam_room_rules` and
  `config_snapshot` freeze the effective configuration for a room. A student's pre-generated fixed paper is an
  `attempt` in `READY` state, with its ordered `attempt_questions` and
  `attempt_options`; starting the room activates it and does not redraw it.
- `generation_spec` describes a versioned question generator. The generated
  parameters and rendered content are snapshotted on each attempt question so
  an MSSV-specific form can be reproduced exactly without depending on a future
  generator implementation.
- An answer becomes current only after the student confirms it. Store current
  state in `attempt_answers`; record accepted, idempotent saves in
  `answer_events`. The backend must lock/check the attempt and compare
  `client_seq` before updating, then ACK only after commit. `answer_value` is a
  validated JSON value (for example, one option ID, a list of option IDs, or a
  numeric response); its shape must match the question type.
- Correct answers for generated exam questions live in
  `private.attempt_answer_keys`. The renderer must never receive these values
  before the room's result-release policy allows it.
- `exam_rooms.ends_at` is the current room deadline and `attempts.ends_at` is
  the student's effective deadline. Every pause, resume, extension, or recovery
  adjustment is appended to `room_time_events` in the same transaction that
  updates the room and its active attempts.
- `room_participants` and `attempts` have uniqueness constraints to make room
  joins and exam-form creation idempotent. Capacity limits (50 students per
  room, 5 running rooms, 10 waiting rooms) still require a transaction that
  locks a shared room/configuration row while checking and changing capacity.
- `updated_at`, business authorization, allowed state transitions, “exactly one
  correct option” validation, selecting enough eligible questions, and
  enforcing immutable question versions are backend responsibilities. The
  migration provides the relational keys and row-level access boundary.
- The final migration enables RLS with no client-facing policies and revokes
  access from Supabase's `anon`/`authenticated` roles when those roles exist.
  Use a backend-only database role/secret; never expose it to Electron.

