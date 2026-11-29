# model-data

Raw football data for the prediction model: a nightly backfill, a daily odds collector and a read-only copy of the
production prediction ledger. Step 1 of the model upgrade: it collects data and changes nothing users see.

It is a **separate batch job with its own database**. It never runs inside `prediction-service`, and the production
database is touched only through a read-only role (`sql/ledger_readonly_role.sql`).

```
API-Football ──► model-data (container, 01:00-05:00 UTC) ──► model-db (own Postgres, own volume, no internet)
                      ▲                                            │ pg_dump / tunnel
production ledger ────┘ read-only role, ledger tables only         ▼
                                                      training on a dev machine (never on the server)
```

## Commands

```
python -m model_data migrate        apply migrations (also done at every start)
python -m model_data status         checklist progress, API calls today, last stop reason (no API call)
python -m model_data night          odds, then backfill, inside the window  (--force: now; --max-calls N: cap the run)
python -m model_data serve          what the container runs: one `night` per day
python -m model_data sync-ledger    copy the ledger through the read-only role (LEDGER_DATABASE_URL)
```

## Rules the code enforces (all tested)

- Our calls stay under `limit_day / 3` (2,500 of 7,500); the odds collector keeps a reserve of 100 calls a day.
- Stop when the whole account has used 80 % of the day; never start if the quota cannot be read; never cross midnight UTC.
- A task and its data are committed together: a crash repeats nothing and loses nothing. Next day it resumes.
- Odds are stored only if captured before kick-off (SQL `CHECK`); standings are not stored (the API only returns today's
  table, which would leak the future into a past match).
- Raw API payloads are kept next to the typed columns, so features can be rebuilt without new calls.

## Tests

Real PostgreSQL, one scratch database per test; the provider is simulated with `httpx.MockTransport`.

```
docker run -d --name pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:16-alpine
pip install -r requirements-dev.txt && pytest
```

Without a database the tests skip locally; with `CI` set they fail instead.
