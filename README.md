TaskFlow
========

TaskFlow is a full stack engineering workspace and internal project management platform. It combines a Next.js 14 (TypeScript) frontend with an asynchronous FastAPI (Python 3.12) backend, PostgreSQL, Redis, S3 and SQS (via AWS or local Floci emulation), and Brevo transactional email delivery.


1. About the Project
====================

TaskFlow is built for engineering teams to plan, track, and audit work across multiple projects from a single workspace. It provides:

1. Interactive Kanban Board: Create, update, filter, and move tasks across customizable workflow columns (TODO, In Progress, In Review, Done, or custom columns with reordering).
2. Multi Project Management: Organize work into distinct projects with dedicated keys, member assignments, and progress tracking.
3. Role Based Access Control (RBAC): ADMIN and MEMBER roles governing user provisioning, project administration, and column or task mutations.
4. Invite Based Onboarding and Auth: NextAuth.js credential authentication backed by FastAPI JWT access and refresh tokens, bcrypt password hashing, email invitations, and OTP or token based password resets.
5. Live Analytics and Dashboard: Sprint and task distribution, workload insights, and completion metrics powered by Recharts and backend aggregation endpoints.
6. Asynchronous Activity and Audit Logging: Domain actions emit events to an SQS queue that an embedded background worker batches and persists idempotently to PostgreSQL.
7. S3 Avatar Uploads: Direct browser to S3 or Floci avatar uploads using backend generated presigned URLs with size and MIME validation.


2. Architecture and End to End Working Flow
===========================================

TaskFlow separates presentation and session handling from domain logic and persistence.

System Flow Overview:

  Browser / Client
    → Next.js 14 Frontend (:3000) and NextAuth.js (/api/auth)
    → API Client Bridge (src/lib/db.ts) and Rewrites (next.config.js)
    → FastAPI Backend (:8000, /task_management/api/v1)
        ├── PostgreSQL (asyncpg + SQLAlchemy 2.0 + Alembic)
        ├── Redis (caching, sessions, rate limiting)
        ├── S3 / Floci (presigned avatar uploads)
        ├── Brevo REST API v3 (transactional emails over HTTPS 443)
        └── SQS Activity Queue → ActivitySQSWorker → PostgreSQL (bulk idempotent audit logs)

How a Request Flows Through the System:

1. Authentication and Session Lifecycle:
   Users sign in through NextAuth CredentialsProvider in src/pages/api/auth/[...nextauth].ts.
   NextAuth calls FastAPI POST /task_management/api/v1/auth/login, receives an accessToken, refreshToken, and user metadata, and stores them in an encrypted NextAuth JWT session cookie.
   When the backend access token nears expiry, NextAuth automatically calls /task_management/api/v1/auth/refresh while deduplicating concurrent refresh calls.

2. Frontend to Backend Routing:
   Client components use TanStack React Query hooks in src/hooks/ and Zustand stores in src/store/ to interact with /api.
   Next.js API handlers in src/pages/api/ validate requests with Zod schemas in src/lib/validators.ts and forward domain calls via the backend client bridge in src/lib/db.ts, while next.config.js provides fallback rewrites to /task_management/api/v1.

3. Backend Layered Processing:
   Every HTTP request passes through RequestTrackingMiddleware (attaching X_Request_ID and X_Process_Time headers and sanitized logging) and CORS middleware.
   Routers in backend/app/routers/ handle HTTP validation and dependency injection (JWT auth, RBAC, Redis rate limiting).
   Services in backend/app/services/ orchestrate business rules, Redis caching, S3 presigned URLs, Brevo email templates in backend/app/templates/emails/, and SQS event publishing.
   DAOs in backend/app/daos/ and Models in backend/app/models/ execute async SQLAlchemy 2.0 queries against PostgreSQL.

4. Background Activity Worker:
   On FastAPI startup (lifespan in backend/app/main.py), Redis is initialized, idempotent seed data is verified via backend/app/seed/seed_data.py, and ActivitySQSWorker starts as an async background task.
   The worker long polls the activity queue, buffers up to 50 events or 3 seconds, and bulk inserts them into PostgreSQL using ON CONFLICT DO NOTHING on event_id before deleting messages from SQS.

5. Media and Email Delivery:
   For avatars, the frontend requests a presigned upload URL (/api/users/avatar/upload-url), uploads directly to S3 or Floci, and confirms the upload (/api/users/avatar/confirm).
   For emails, member invitations, password resets, and task assignment notifications are rendered with Jinja2 HTML templates and sent over HTTPS (port 443) via Brevo REST API v3, avoiding outbound SMTP port blocks on cloud platforms.


3. Tech Stack
=============

Frontend: Next.js 14 (Pages Router), React 18, TypeScript, Tailwind CSS, Lucide React
State and Forms: TanStack React Query v5, Zustand v5, React Hook Form, Zod, Recharts
Frontend Auth: NextAuth.js v4 (Credentials Provider, JWT strategy)
Backend: Python 3.12+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0 (Async), Alembic
Database and Cache: PostgreSQL (asyncpg), Redis
Cloud and Local AWS: boto3 (S3, SQS, Secrets Manager), Floci (local AWS emulator)
Email: Brevo REST API v3 (httpx, Jinja2 templates)
Tooling and QA: uv, pytest, pytest_asyncio, Biome, ESLint, Docker, Docker Compose


4. Project Structure
====================

TaskFlow/
  backend/
    alembic/                  Database migrations
    app/
      core/                   Config, DB, Redis, security, middleware, rate limiter
      daos/                   Data Access Objects (async SQLAlchemy)
      models/                 ORM models (User, Project, BoardColumn, Task, Activity, Token)
      routers/                FastAPI routers (/task_management/api/v1)
      schemas/                Pydantic request and response schemas
      seed/                   Idempotent startup seeding
      services/               Business logic, S3, SQS producer, Brevo email
      templates/emails/       Jinja2 HTML email templates
      workers/                Embedded ActivitySQSWorker
      main.py                 FastAPI app factory and lifespan hooks
    scripts/                  Pre deployment gate (pre-deployment.sh and pre_deployment.py)
    tests/                    Pytest unit and integration test suite
    Dockerfile
    pyproject.toml
  src/
    components/               UI modules (analytics, dashboard, kanban, projects, tasks, users)
    hooks/                    React Query hooks (useTasks, useProjects, useColumns, useUsers, useDashboard)
    lib/                      Backend bridge (db.ts), authHelper.ts, emailService.ts, validators.ts
    pages/                    Next.js pages and /api proxy and auth routes
    scripts/                  Frontend pre deployment env validator
    store/                    Zustand stores (tasks, theme, toast)
    types/                    Shared TypeScript interfaces
  infra/                      Infrastructure initialization scripts
  docker-compose.yml          Multi service orchestration (backend and frontend)
  Dockerfile                  Multi stage Next.js production image
  .env.example                Root environment template
  package.json


5. Getting Started
==================

Prerequisites:
1. Node.js 20.x with npm
2. Python 3.12+ and uv for backend dependency management
3. PostgreSQL and Redis running locally or via Docker
4. Floci or AWS credentials for S3 avatar storage and SQS activity queue

Step 1: Clone and Configure Environment

  git clone https://github.com/sriramselvaraj9/TaskFlow.git
  cd TaskFlow
  cp .env.example .env
  cp backend/.env.example backend/.env

Configure the following key variables in your environment files:
1. Auth and Security: NEXTAUTH_URL, NEXTAUTH_SECRET, JWT_SECRET
2. Database and Cache: DATABASE_URL, REDIS_URL
3. Service URLs: BACKEND_URL, NEXT_PUBLIC_API_URL, FRONTEND_URL, CORS_ORIGINS
4. Email (Brevo): BREVO_API_KEY, BREVO_USER, BREVO_FROM
5. AWS and Floci: AWS_ENDPOINT_URL, S3_AVATAR_BUCKET, SQS_ACTIVITY_QUEUE_NAME, SQS_ACTIVITY_DLQ_NAME

Step 2: Run with Docker Compose

Ensure your external localdb_default network (PostgreSQL and Redis) is running if using the default docker-compose.yml network configuration, then build and start the services:

  npm run docker:build
  npm run docker:up

Endpoints once running:
1. Frontend: http://localhost:3000
2. Backend API: http://localhost:8000/task_management/api/v1/health

Step 3: Run Locally (Without Docker)

Backend (FastAPI):

  cd backend
  uv sync
  uv run alembic upgrade head
  uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

Frontend (Next.js):

  npm install
  npm run dev

Open http://localhost:3000 in your browser.

Default Seeded Account:

On startup, backend/app/seed/seed_data.py idempotently seeds the default Kanban columns (TODO, IN_PROGRESS, IN_REVIEW, DONE) and an initial administrator account:

Role: ADMIN
Email: sriramccbp@gmail.com
Password: AdminPass@2026

Change the default password immediately in non development environments.


6. API Overview
===============

All backend endpoints are mounted under /task_management/api/v1:

1. health (/health): Service liveness and readiness checks
2. auth (/auth): Login, token refresh, logout, invite acceptance, forgot and reset password
3. users (/users): User listing, member invitation and creation, profile updates, S3 avatar presigned URLs
4. projects (/projects): Multi project CRUD and member associations
5. columns (/columns): Kanban column CRUD and drag and drop ordering
6. tasks (/tasks): Task CRUD, filtering, status and column transitions, and assignments
7. dashboard (/dashboard): Aggregated analytics, velocity, and workload metrics
8. activities (/activities): Paginated audit log queries


7. Testing and Pre Deployment Checks
====================================

Frontend:
  npm run type-check
  npm run biome:check
  npm run predeploy
  npm run build

Backend:
  cd backend
  uv run pytest
  sh scripts/pre-deployment.sh


8. License
==========

This project is licensed under the MIT License.
