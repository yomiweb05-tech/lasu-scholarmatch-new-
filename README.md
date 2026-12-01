# LASU ScholarMatch

A scholarship discovery and recommendation platform for Lagos State University students. ScholarMatch helps students find, save, and track scholarship opportunities that match their academic profile, with eligibility-first ranking and transparent explanations.

## Project plan

1. Establish the data model and API for accounts, student profiles, scholarships, saves, applications, recommendations, and notifications.
2. Implement role-protected authentication and student workflows.
3. Add eligibility-first recommendation ranking with readable explanations.
4. Build the responsive student and administrator interfaces against the API.
5. Add focused recommendation tests and document setup, limitations, and deployment.

## Architecture

```text
React + TypeScript + Vite
          | REST / bearer JWT
FastAPI application
  |-- authentication and role checks
  |-- scholarship and student workflows
  |-- eligibility filtering + content similarity ranking
SQLAlchemy ORM
          |
PostgreSQL (production) / SQLite (local development)
```

The recommendation engine uses mandatory eligibility checks followed by a transparent weighted ranking. Scikit-learn TF-IDF/cosine similarity contributes text relevance. The score is a relevance indicator, not a probability of award, and no model-performance claims are made.

## Data model

`users` owns optional one-to-one `student_profiles`; `scholarships` contains verification status and structured eligibility fields. `saved_scholarships`, `applications`, `recommendations`, and `notifications` reference users and scholarships with foreign keys and uniqueness constraints where duplicate records are not useful. `audit_logs` records administrative mutations. Fields for interests, achievements, eligible departments/faculties/levels, and required documents use JSON columns (JSONB on PostgreSQL).

## Interface structure

- Public entry: sign in/register and an explanation of the service.
- Student workspace: overview, profile editor, recommendations, scholarship discovery, saved opportunities, and application tracking.
- Personalized recommendations require faculty, department, academic level, CGPA, and at least one scholarship interest. Financial-need category and achievements are optional.
- Administrator workspace: active data counts, scholarship publishing and review, and student/application overview.

## Local setup

### Backend (terminal 1)

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python -m alembic upgrade head
uvicorn app.main:app --reload
```

The API loads `backend/.env` automatically. Edit it to set `DATABASE_URL`, `JWT_SECRET`, `APP_ENV`, and `CORS_ORIGINS` as needed; the defaults work for local development with SQLite.

API docs: `http://localhost:8000/docs`.

For a database created by an earlier version that used `create_all` before Alembic was introduced, back it up first, then mark the existing schema as the initial revision before upgrading:

```powershell
python -m alembic stamp fa89c839fed9
python -m alembic upgrade head
```

To seed the curated scholarship directory (only runs when the table is empty):

```powershell
python -m app.seed_data
```

The seed inserts verified, active listings with official provider URLs so the directory is immediately usable. Review each listing with its provider before relying on it.

New registrations are student accounts. Create an administrator deliberately by setting `ADMIN_EMAIL` and `ADMIN_PASSWORD` before starting the API; the configured account is created or promoted on startup.

### Administrator access

The first administrator can be created in two ways:

- In the app: while no administrator exists, the sign-in page shows an **Admin setup** option to create the first administrator account.
- Via environment: set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before starting the API.

Once an administrator exists, sign in with those credentials to open the administration workspace, where you can create additional administrators, post and review scholarship listings, and browse the student database (registered users and their profiles). The first-admin setup endpoint is automatically disabled after an administrator is configured.

### Frontend (terminal 2)

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Keep both terminals running while using the app; the Vite development server proxies `/api` requests to the FastAPI service at `http://127.0.0.1:8000`. Set `VITE_API_URL` only when the API is available at a different browser-accessible URL.

## Environment configuration

- `DATABASE_URL`: SQLAlchemy URL; defaults to a local SQLite database. Use managed PostgreSQL in production.
- `JWT_SECRET`: required in production; development has a local-only fallback.
- `APP_ENV=production`: prevents startup without a configured `JWT_SECRET`.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`: optional first administrator bootstrap credentials.
- `CORS_ORIGINS`: comma-separated allowed origins; defaults to Vite local development origins.

## Scholarship data

The database seeds a curated set of real scholarship programs on first run (Nigerian national schemes plus major international awards), published as verified and active so the directory is usable immediately. Each record carries structured eligibility fields and an official provider application URL.

Administrators can add, edit, review, and archive listings. Newly created or edited records are marked `unverified` and stay hidden from students until an administrator confirms the details and publishes them. Only active, verified, unexpired listings are visible to students. Verify each listing with its provider before relying on it.

## Production checklist

- Configure HTTPS, a strong `JWT_SECRET`, production CORS origins, database backups, rate limiting at the edge, and an approved privacy/retention policy.
- Use managed PostgreSQL instead of SQLite.
- Add official application URLs to scholarship records before publishing.
- Remove admin bootstrap credentials after initial setup.
- Verify each scholarship listing with its provider before marking it `verified`.
