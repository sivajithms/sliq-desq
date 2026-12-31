# SliqDesk

SliqDesk is a multi-tenant support desk SaaS built with **TypeScript**, **Node.js (Express)**, **React (Vite)**, **Socket.IO**, **PostgreSQL**, and **Docker Compose**.

---

## 1. Setup

### Run with Docker Compose (recommended)

From a fresh clone, no manual edits or `.env` copy are required (every variable in `docker-compose.yml` has a working default):

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

To customize ports, passwords, or SLA timings, copy `.env.example` to `.env` and adjust values before running Compose.

### Visualize the Database with Prisma Studio (Optional)

Prisma CLI is installed only as a root `devDependency` for inspecting the database locally (runtime queries and migrations remain pure parameterized `pg` SQL in `packages/server/src/db`):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
npm run db:studio
```

Make sure `DATABASE_URL` in `.env` points to the exposed port (default `localhost:5433`), then open **http://localhost:5555**. (Default `docker compose up` intentionally does not bind a Postgres port to the host, avoiding port conflicts on fresh machines.)

### Seeded Logins

On startup (`SEED_ON_STARTUP=true`), SliqDesk idempotently seeds **2 organizations** with 1 user per role and sample tickets.

Default password for all seeded accounts: **`Password123!`**

| Organization | Role | Email |
| :--- | :--- | :--- |
| **Acme Corp** (`acme-support`) | Admin | `admin@acme.test` |
| **Acme Corp** (`acme-support`) | Agent | `agent@acme.test` |
| **Acme Corp** (`acme-support`) | Viewer | `viewer@acme.test` |
| **Globex Inc** (`globex-help`) | Admin | `admin@globex.test` |
| **Globex Inc** (`globex-help`) | Agent | `agent@globex.test` |
| **Globex Inc** (`globex-help`) | Viewer | `viewer@globex.test` |

### Local Development (without Docker for app containers)

```bash
npm install
cp .env.example .env   # ensure PostgreSQL is running and matches DATABASE_URL
npm run dev:server     # Express API + Socket.IO on http://localhost:4000
npm run dev:worker     # SLA background worker (separate terminal)
npm run dev:client     # Vite dev server on http://localhost:5173 (proxies /api & /socket.io)
```

### Tests, Lint, Format & Build

```bash
npm test               # Vitest unit tests covering critical domain & service paths
npm run lint           # ESLint across shared, server, and client
npm run format:check   # Prettier formatting check
npm run typecheck      # Strict TypeScript checks across all packages
npm run build          # Production builds for shared, server, and client
```

A Husky pre-commit hook (`.husky/pre-commit`) automatically runs `lint-staged` (ESLint + Prettier on staged files) and `npm test` before each commit.

### How to Trigger an SLA Alert

Default SLA limits are intentionally short for quick review:
- `SLA_URGENT_MINUTES=1`
- `SLA_HIGH_MINUTES=2`
- `SLA_POLL_INTERVAL_SECONDS=10`

1. Log in as `admin@acme.test` (or `agent@acme.test`).
2. Either wait ~1 minute for the seeded urgent ticket **"SSO login redirects to blank page"** (no comments yet), **or** create a new ticket with priority **Urgent** and do **not** comment on it.
3. Within ~10 seconds after the SLA deadline passes, the separate `worker` container flags the ticket as overdue in PostgreSQL and emits `pg_notify('sliqdesk_sla_overdue', ...)`.
4. The `api` container broadcasts `sla:overdue` to `org:<id>`, showing a live red banner across all open sessions in that organization and marking the ticket **SLA Overdue**.
5. To verify durability across restarts, stop and restart `api` (`docker compose restart api`) after creating an urgent ticket — the SLA check still fires on time because `sla_due_at` is persisted in PostgreSQL and processed by `worker`.

---

## 2. Architecture

```mermaid
flowchart LR
  Browser["React SPA (Socket.IO Client)"]
  Nginx["web (Nginx :3000)"]
  API["api (Express + Socket.IO :4000)"]
  Worker["worker (SLA Poller)"]
  DB[("PostgreSQL 16")]

  Browser -->|"HTTP /api & WS /socket.io"| Nginx
  Nginx -->|"Same-origin proxy"| API
  API -->|"Parameterized SQL"| DB
  Worker -->|"FOR UPDATE SKIP LOCKED"| DB
  Worker -->|"pg_notify (same tx)"| DB
  DB -->|"LISTEN sliqdesk_sla_overdue"| API
```

### Package Layout

- **`packages/shared` (`@sliqdesk/shared`)** — Single source of truth for enums (`Role`, `TicketStatus`, `TicketPriority`), status transition rules, Zod validation schemas, DTO types, `API_ROUTES`, and typed Socket.IO event contracts (`ServerToClientEvents`).
- **`packages/server` (`@sliqdesk/server`)** — Layered Express backend:
  - `http/routes` & `http/middleware`: input validation, cookie auth, role guards, centralized error handler.
  - `domain`: pure RBAC/ownership policies (`policies.ts`), SLA deadline rules (`sla.ts`), and typed HTTP errors (`errors.ts`).
  - `services`: business logic with injected repository interfaces and `RealtimePublisher` (DIP — trivially unit-testable without a database).
  - `repositories`: all SQL queries live here, parameterized and scoped by `organization_id`.
  - `realtime`: Socket.IO cookie-auth server (`socketServer.ts`) and Postgres `LISTEN` bridge (`pgListener.ts`).
  - `worker`: independent Node process running `SlaWorker` against `SlaService`.
- **`packages/client` (`@sliqdesk/client`)** — Feature-organized React SPA with dedicated `httpClient.ts`, `socketClient.ts`, `AuthContext.tsx`, and feature hooks (`useTickets`, `useTicketDetail`, `useMembers`) encapsulating loading, error, cleanup, and reconnect states.

---

## 3. Key Decisions & Trade-Offs

| Area | Choice | Trade-Off / Reasoning |
| :--- | :--- | :--- |
| **Tenant isolation** | Mandatory `organization_id` column on every tenant table + **composite foreign keys** `(organization_id, id)` + mandatory `organizationId` first param in repositories + `404` on cross-org lookups | Cross-org links (e.g., assigning a Globex user to an Acme ticket) are physically impossible even if app code had a bug. Returning `404` instead of `403` avoids leaking ID existence. Trade-off: slightly wider FK/index definitions, no RLS needed for a small single-schema app. |
| **Data model & member removal** | Raw `pg` + versioned SQL migrations; **soft-delete** (`removed_at`) with partial unique index on `LOWER(email) WHERE removed_at IS NULL` | Zero ORM magic; SQL is inspectable and indexed. Removing a member preserves ticket/comment authorship history, deletes active sessions, unassigns active tickets, and allows re-inviting the same email later. Concurrent admin removals lock active admin rows (`FOR UPDATE`) so an org can never lose its last admin. |
| **Authentication** | Opaque random session token (SHA-256 hashed in Postgres `sessions`) delivered via `httpOnly`, `SameSite=Lax` cookie | Instant server-side revocation on logout and member removal, and every request/handshake reads the user's *live* role from DB. Same-origin Nginx proxying removes CORS complexity. Trade-off: one indexed DB lookup per request (easily cached or paired with short-lived tokens at scale). |
| **Real-time updates** | Socket.IO authenticated via the `httpOnly` cookie in the handshake; server **exclusively** assigns `org:<id>` and `user:<id>` rooms | Clients can never request to join another org's room. All mutations go over validated REST endpoints, while sockets push sanitized DTOs (`ticket:created`, `ticket:updated`, `comment:created`, `sla:overdue`, `member:changed`, `session:revoked`). |
| **Background SLA processing** | Dedicated `worker` container polling with `FOR UPDATE SKIP LOCKED`, updating `sla_overdue_at`, and calling `pg_notify` inside the **same transaction**; `api` listens with `LISTEN` | Zero extra infra (no Redis container), survives API and worker restarts independently, safe across multiple workers, and atomic (rollback never emits a phantom alert). Trade-off: `LISTEN/NOTIFY` does not buffer messages while an API listener is temporarily disconnected; the durable `sla_overdue_at` flag ensures clients always see accurate state on reconnect/refetch. |

---

## 4. API

Full OpenAPI 3.1 specification: [docs/openapi.yaml](docs/openapi.yaml).

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | DB readiness probe (`200` / `503`) |
| `POST` | `/api/auth/signup` | Public | Creates org + Admin + session cookie |
| `POST` | `/api/auth/login` | Public | Authenticates and sets session cookie |
| `POST` | `/api/auth/logout` | Auth | Revokes session and clears cookie |
| `GET` | `/api/auth/me` | Auth | Returns current user + organization |
| `GET` | `/api/members` | Auth | Lists active org members (powers Admin page & Assignee dropdowns) |
| `POST` | `/api/members` | Admin | Adds member with initial password |
| `PATCH` | `/api/members/:id` | Admin | Updates member role (protects last Admin) |
| `DELETE` | `/api/members/:id` | Admin | Soft-removes member, revokes sessions, unassigns active tickets |
| `GET` | `/api/tickets` | Auth | Filters: `status`, `priority`, `assigneeId` (`unassigned` or UUID), `page`, `limit` |
| `POST` | `/api/tickets` | Admin / Agent | Creates ticket; sets `sla_due_at` for `high`/`urgent` |
| `GET` | `/api/tickets/:id` | Auth | Ticket detail + comments |
| `PATCH` | `/api/tickets/:id` | Admin / Agent* | Updates `status`, `priority`, `assigneeId`; enforces transitions & closed immutability |
| `POST` | `/api/tickets/:id/comments` | Admin / Agent | Adds comment on non-closed ticket; sets `first_agent_response_at` if unset |

*\*Agent may only update tickets assigned to them or unassigned.*

All errors share a consistent envelope: `{ "error": { "code": "...", "message": "...", "details": ... } }`.

---

## 5. Implementation Status

| Requirement | Status | Notes |
| :--- | :--- | :--- |
| Sign up creates org + Admin | Done | Atomic transaction in `PgAuthRepository.createOrganizationWithAdmin`. |
| Log in / log out | Done | DB-backed `httpOnly` session cookie with immediate server-side revocation. |
| Admin member management | Done | Add (initial password), change role, soft-remove with session revocation, ticket unassignment, and last-admin protection. |
| Strict tenant isolation & RBAC | Done | Composite FKs, mandatory `organizationId` repository scoping, pure policy checks, `404` on cross-org IDs. |
| Tickets & status transitions | Done | `open ↔ in_progress → resolved → closed` (`resolved → in_progress`, `open/in_progress → closed`); `closed` tickets block both edits and comments (`409`). |
| Filtering & pagination | Done | `status`, `priority`, `assigneeId` (incl. `unassigned`), `page`, `limit`. |
| Comments | Done | Admin/Agent only on non-closed tickets; records `first_agent_response_at`. |
| Real-time updates | Done | Socket.IO with cookie handshake and server-assigned `org:<id>` / `user:<id>` rooms. |
| Durable configurable SLA alert | Done | Separate `worker` container with `FOR UPDATE SKIP LOCKED` + transactional `pg_notify` + `LISTEN` bridge. |
| Frontend (all views, role-aware, live) | Done | Login, Signup, Tickets (filters, pagination, create), Ticket Detail (allowed transitions, comments), Members (Admin), live SLA banner, connection indicator. |
| Docker Compose, `.env.example`, seed | Done | Fresh clone starts `db`, `api`, `worker`, `web` with zero manual steps and idempotent 2-org seed. |
| Linting, formatting, unit tests | Done | ESLint 9, Prettier, and Vitest unit tests covering critical domain & service paths. |
| Multi-instance Socket.IO adapter | Not done | Optional extra. Would add `@socket.io/redis-adapter` if running multiple `api` replicas. |
| Per-org rate limiting / caching / CI / audit log | Not done | Optional extras deliberately skipped to keep required scope crisp and readable. |
| Automated DB integration / E2E tests | Not done | Optional extra; current tests mock repository interfaces cleanly for fast unit coverage. |

---

## 6. Assumptions

- **Viewer comments (spec discrepancy, p. 3)**: The *Tickets and comments* prose says "Members can add comments", while the *Roles and permissions* table explicitly says **Viewer = No**. The permissions table is treated as authoritative.
- **Member onboarding**: Because local evaluation has no email service, Admins provide an initial password when adding a member so the account is immediately usable.
- **Priority enum**: Spec names `high` and `urgent`; full enum is `low | medium | high | urgent` (default `medium`).
- **Closed ticket immutability**: Both ticket field updates and new comments are rejected with `409 Conflict` once a ticket reaches `closed`.
- **SLA timing semantics**:
  - Escalating `low`/`medium` → `high`/`urgent` (with no agent response yet) starts the SLA clock from that update.
  - Escalating `high` → `urgent` uses `min(existingDue, now + urgentLimit)` so escalation never extends a deadline.
  - Downgrading to `low`/`medium` before response clears pending SLA tracking.
  - Resolving or closing a ticket excludes it from overdue alerts.
- **Template**: Built from scratch without a starter boilerplate.

---

## 7. Next Steps

### With More Time
- Add PostgreSQL-backed **integration tests** (e.g., Testcontainers) asserting composite FKs, cross-org isolation on every endpoint, concurrent last-admin protection, and full SLA worker → `LISTEN/NOTIFY` → Socket.IO delivery.
- Add an **audit log** table capturing ticket field edits and member role changes.
- Add a GitHub Actions **CI workflow** running `lint`, `format:check`, `typecheck`, `test`, and `build`.
- Add **per-organization rate limiting** and **CSRF double-submit/Origin check** as defense in depth.

### At 100× Load
- **Horizontal API scaling**: Run multiple `api` replicas behind a load balancer with `@socket.io/redis-adapter` (or sticky sessions + Redis pub/sub) so Socket.IO broadcasts reach all connected clients regardless of replica.
- **Durable event bus**: Replace Postgres `LISTEN/NOTIFY` with a transactional outbox + Redis Streams / BullMQ / Kafka so notifications are never missed across transient listener disconnects.
- **Read scaling & indexes**: Add read replicas for ticket list/detail queries, move session lookups to Redis with short TTLs, and switch deep pagination from `OFFSET` to **keyset (cursor) pagination**.
- **Ticket partitioning**: Partition `tickets` and `comments` by `organization_id` or move noisy enterprise tenants onto dedicated DB shards/schemas.

---

## 8. AI Usage

- **Tool used**: Antigravity (AI coding assistant) with workspace-local `research`, `plan`, and `implement` skills defined in `.agents/skills/`.
- **What it was used for**: Extracting structured requirements, planning the SOLID/DRY monorepo architecture, scaffolding shared contracts/backend/worker/React UI/Docker configs, writing Vitest unit tests, and drafting OpenAPI + README docs.
- **Suggestion corrected/rejected**:
  1. An initial thought of running the SLA worker as an in-process `setInterval` inside `api` was replaced with a separate `worker` container using `FOR UPDATE SKIP LOCKED` + transactional `pg_notify`, decoupling background polling from API restarts while keeping zero extra infrastructure (no Redis).
  2. During planning, we caught that a separate `worker` container cannot emit directly to Socket.IO clients connected to the `api` container; Postgres `LISTEN/NOTIFY` was introduced cleanly as the bridge.
