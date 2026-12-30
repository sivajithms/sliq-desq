# SliqDesk — Implementation Plan

Based on: [docs/research/sliqdesk.md](file:///d:/kannan/freelance/sliqdesk/docs/research/sliqdesk.md)  
Guided by: [AGENTS.md](file:///d:/kannan/freelance/sliqdesk/AGENTS.md) (TypeScript, Node.js, React, Socket.IO, PostgreSQL, Docker — readable, simple, SOLID, DRY).

---

## 1. Stack Choices & Rationale

| Layer | Choice | One-Line Rationale |
| :--- | :--- | :--- |
| Monorepo | **npm workspaces** (`shared`, `server`, `client`) | Built into npm 10; zero extra tool to explain. |
| Language | **TypeScript** (strict mode) | Shared types & contracts across client, server, and sockets. |
| Backend HTTP | **Express 4** | Explicitly preferred in the PDF (p. 4, 7) and straightforward middleware layering. |
| Validation | **Zod** | Single source of truth for runtime validation and inferred TS types. |
| Database | **PostgreSQL 16** + **`pg`** | Explicit parameterized SQL and composite FKs — transparent tenant isolation, no ORM magic. |
| Auth | **DB-backed opaque session** (`httpOnly`, `SameSite=Lax` cookie) + `bcryptjs` | Instant revocation on logout/removal, always checks live role, no native build issues in Alpine. |
| Real-time | **Socket.IO** (`socket.io` / `socket.io-client`) | Confirmed stack; typed event maps, built-in rooms, automatic reconnects. |
| Background SLA | **Separate Node worker container** + **`FOR UPDATE SKIP LOCKED`** + **Postgres `LISTEN/NOTIFY`** | Durable across restarts, zero Redis dependency, transactional flag + notify, decoupled from API. |
| Frontend | **React 18 + Vite + React Router 6** + plain CSS (design tokens) | Lightweight, fast builds, focused on correctness over UI library bloat. |
| Testing | **Vitest** | Fast native TS test runner, minimal config, single `npm test` command. |
| Code Quality | **ESLint 9** (flat config) + **Prettier** | Single `npm run lint` and `npm run format:check` commands. |
| Runtime / Proxy | **Docker Compose** (`db`, `api`, `worker`, `web` Nginx) | Same-origin SPA + `/api` + `/socket.io` proxy; fresh clone runs with zero edits. |

---

## 2. Folder Structure

```text
sliqdesk/
├── AGENTS.md
├── docs/
│   ├── research/sliqdesk.md
│   ├── plans/sliqdesk.md
│   └── openapi.yaml
├── .env.example
├── .gitignore
├── .dockerignore
├── docker-compose.yml
├── eslint.config.mjs
├── prettier.config.mjs
├── tsconfig.base.json
├── package.json
├── packages/
│   ├── shared/                      # @sliqdesk/shared — Single source of truth
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts
│   │       ├── domain.ts            # Role, TicketStatus, TicketPriority, transitions
│   │       ├── schemas.ts           # Zod schemas + DTO types (auth, member, ticket, comment)
│   │       ├── events.ts            # Socket.IO event names & typed event maps
│   │       └── api.ts               # API_ROUTES constants + ApiErrorResponse
│   ├── server/                      # @sliqdesk/server — API + Worker
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts             # API entrypoint (migrations, seed, HTTP+WS, PG listener, shutdown)
│   │       ├── app.ts               # Express app factory (testable, no side effects)
│   │       ├── worker/
│   │       │   ├── index.ts         # Worker entrypoint (polling loop, graceful shutdown)
│   │       │   └── slaWorker.ts     # Scheduler wrapping SlaService
│   │       ├── config/
│   │       │   └── env.ts           # Zod-validated env config
│   │       ├── db/
│   │       │   ├── pool.ts          # pg Pool + transaction helper
│   │       │   ├── migrate.ts       # Versioned SQL migration runner
│   │       │   ├── seed.ts          # Idempotent 2-org seed (6 users + tickets + comments)
│   │       │   └── migrations/
│   │       │       └── 001_initial_schema.sql
│   │       ├── domain/
│   │       │   ├── errors.ts        # AppError, BadRequest/Unauthorized/Forbidden/NotFound/Conflict
│   │       │   ├── policies.ts      # Pure RBAC & ownership rules
│   │       │   └── sla.ts           # Pure SLA deadline computation helpers
│   │       ├── repositories/
│   │       │   ├── types.ts         # Repository interfaces (DIP)
│   │       │   ├── authRepository.ts
│   │       │   ├── memberRepository.ts
│   │       │   ├── ticketRepository.ts
│   │       │   └── slaRepository.ts
│   │       ├── services/
│   │       │   ├── authService.ts
│   │       │   ├── memberService.ts
│   │       │   ├── ticketService.ts
│   │       │   └── slaService.ts
│   │       ├── realtime/
│   │       │   ├── types.ts         # RealtimePublisher interface (DIP)
│   │       │   ├── socketServer.ts  # Socket.IO auth handshake, org/user rooms, publisher impl
│   │       │   └── pgListener.ts    # LISTEN sliqdesk_sla_overdue → broadcasts to org room
│   │       └── http/
│   │           ├── middleware/
│   │           │   ├── auth.ts      # requireAuth, requireRole, cookie helpers
│   │           │   ├── validate.ts  # Zod body/query/params validator
│   │           │   └── errorHandler.ts
│   │           └── routes/
│   │               ├── healthRoutes.ts
│   │               ├── authRoutes.ts
│   │               ├── memberRoutes.ts
│   │               └── ticketRoutes.ts
│   └── client/                      # @sliqdesk/client — React SPA
│       ├── Dockerfile
│       ├── nginx.conf               # SPA fallback + /api & /socket.io WS proxy
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── styles.css
│           ├── api/
│           │   ├── httpClient.ts    # Typed fetch wrapper (credentials: include)
│           │   └── socketClient.ts  # Typed Socket.IO wrapper
│           ├── components/
│           │   ├── Layout.tsx
│           │   ├── StatusBadge.tsx
│           │   ├── PriorityBadge.tsx
│           │   ├── ConnectionIndicator.tsx
│           │   └── NotificationBanner.tsx
│           └── features/
│               ├── auth/
│               │   ├── AuthContext.tsx
│               │   ├── LoginPage.tsx
│               │   └── SignupPage.tsx
│               ├── tickets/
│               │   ├── useTickets.ts
│               │   ├── useTicketDetail.ts
│               │   ├── TicketFilters.tsx
│               │   ├── CreateTicketForm.tsx
│               │   ├── TicketsPage.tsx
│               │   └── TicketDetailPage.tsx
│               └── members/
│                   ├── useMembers.ts
│                   └── MembersPage.tsx
```

---

## 3. Data Model & Tenant Isolation (PostgreSQL)

Every tenant-owned table stores `organization_id UUID NOT NULL` and enforces **composite foreign keys** `(organization_id, <fk>)` so cross-org links are impossible even at the database level:

- **`organizations`**: `id UUID PK`, `name TEXT`, `slug TEXT UNIQUE`, `created_at TIMESTAMPTZ`
- **`users`**: `id UUID PK`, `organization_id UUID NOT NULL FK`, `name TEXT`, `email TEXT`, `password_hash TEXT`, `role TEXT CHECK (role IN ('admin','agent','viewer'))`, `removed_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`, `UNIQUE (organization_id, id)`, partial unique index `UNIQUE (lower(email)) WHERE removed_at IS NULL`
- **`sessions`**: `id UUID PK`, `organization_id UUID NOT NULL`, `user_id UUID NOT NULL`, `token_hash TEXT UNIQUE`, `expires_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`, FK `(organization_id, user_id)` → `users (organization_id, id)` ON DELETE CASCADE
- **`tickets`**: `id UUID PK`, `organization_id UUID NOT NULL FK`, `title TEXT`, `description TEXT`, `status TEXT CHECK (status IN ('open','in_progress','resolved','closed'))`, `priority TEXT CHECK (priority IN ('low','medium','high','urgent'))`, `assignee_id UUID NULL`, `created_by UUID NOT NULL`, `first_agent_response_at TIMESTAMPTZ NULL`, `sla_due_at TIMESTAMPTZ NULL`, `sla_overdue_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `UNIQUE (organization_id, id)`, FK `(organization_id, assignee_id)` → `users (organization_id, id)`, FK `(organization_id, created_by)` → `users (organization_id, id)`
- **`comments`**: `id UUID PK`, `organization_id UUID NOT NULL`, `ticket_id UUID NOT NULL`, `author_id UUID NOT NULL`, `body TEXT`, `created_at TIMESTAMPTZ`, FK `(organization_id, ticket_id)` → `tickets (organization_id, id)` ON DELETE CASCADE, FK `(organization_id, author_id)` → `users (organization_id, id)`

Key indexes:
- `idx_tickets_org_filters` on `tickets (organization_id, status, priority, assignee_id, created_at DESC)`
- `idx_tickets_sla_pending` partial index on `tickets (sla_due_at)` `WHERE priority IN ('high','urgent') AND status IN ('open','in_progress') AND first_agent_response_at IS NULL AND sla_overdue_at IS NULL`
- `idx_comments_org_ticket` on `comments (organization_id, ticket_id, created_at ASC)`

Member removal uses **soft-delete** (`removed_at = NOW()`), atomically deletes the user's `sessions`, unassigns their non-closed tickets (`assignee_id = NULL`), preserves ticket/comment authorship history, and notifies Socket.IO to disconnect their live sockets.

---

## 4. Shared Contracts (`@sliqdesk/shared`)

- **Roles**: `'admin' | 'agent' | 'viewer'`
- **Statuses**: `'open' | 'in_progress' | 'resolved' | 'closed'`
- **Allowed Transitions**:
  - `open` → `['in_progress', 'resolved', 'closed']`
  - `in_progress` → `['open', 'resolved', 'closed']`
  - `resolved` → `['in_progress', 'closed']`
  - `closed` → `[]` (immutable — updates and comments rejected with `409`)
- **Priorities**: `'low' | 'medium' | 'high' | 'urgent'` (default `'medium'`)
- **Socket.IO Events (`ServerToClientEvents`)**:
  - `ticket:created` → `TicketSummary`
  - `ticket:updated` → `TicketSummary`
  - `comment:created` → `{ ticketId: string; comment: CommentDto }`
  - `sla:overdue` → `SlaOverdueAlert` (`ticketId, title, priority, status, slaDueAt, slaOverdueAt`)
  - `member:changed` → `{ action: 'added' | 'updated' | 'removed'; memberId: string }`
  - `session:revoked` → `{ reason: string }`
- **Rooms** (server-assigned only — never client-specified):
  - `org:${organizationId}` — all org-wide real-time updates
  - `user:${userId}` — targeted session revocation disconnect
- **Cross-org error semantics**: Looking up another org's ticket or member ID returns `404 Not Found` (never `403`) so existence is not leaked.

---

## 5. REST API Endpoints

| Method | Path | Access | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | DB ping readiness (`200` / `503`) |
| `POST` | `/api/auth/signup` | Public | Creates org + Admin + session cookie (`201`) |
| `POST` | `/api/auth/login` | Public | Authenticates + sets session cookie (`200`) |
| `POST` | `/api/auth/logout` | Auth | Revokes session + clears cookie (`204`) |
| `GET` | `/api/auth/me` | Auth | Current user + organization (`200`) |
| `GET` | `/api/members` | Auth | Lists org members (powers Admin page & Assignee pickers) |
| `POST` | `/api/members` | Admin | Adds member with initial password (`201`) |
| `PATCH` | `/api/members/:id` | Admin | Updates member role; blocks demoting last Admin (`409`) |
| `DELETE` | `/api/members/:id` | Admin | Soft-removes member, revokes sessions, unassigns active tickets (`204`) |
| `GET` | `/api/tickets` | Auth | Filters: `status`, `priority`, `assigneeId` (supports `unassigned`), `page`, `limit` |
| `POST` | `/api/tickets` | Admin / Agent | Creates ticket; computes `sla_due_at` if `high`/`urgent` (`201`) |
| `GET` | `/api/tickets/:id` | Auth | Ticket detail + comments (`404` if missing or other org) |
| `PATCH` | `/api/tickets/:id` | Admin / Agent* | Updates `status`, `priority`, `assigneeId`; enforces transitions & immutability |
| `POST` | `/api/tickets/:id/comments` | Admin / Agent | Adds comment to non-closed ticket; sets `first_agent_response_at` if first |

*\*Agent may only update tickets assigned to them or unassigned.*

---

## 6. Docker Topology (`docker-compose.yml`)

All variables use safe working defaults (`${VAR:-default}`), so a fresh clone runs with `docker compose up --build` and **zero edits**:

1. **`db`** (`postgres:16-alpine`): named volume `pgdata`, `pg_isready` healthcheck.
2. **`api`** (multi-stage Node 22 Alpine): waits for `db` healthy, runs migrations + idempotent seed (`SEED_ON_STARTUP=true`), exposes `/api/health` healthcheck, runs `LISTEN sliqdesk_sla_overdue`.
3. **`worker`** (same server image, command `node packages/server/dist/worker/index.js`): waits for `api` healthy, polls due SLA tickets every `SLA_POLL_INTERVAL_SECONDS` (default `10`), flags overdue + runs `pg_notify` atomically.
4. **`web`** (Vite build → `nginx:1.27-alpine`): published on `http://localhost:${WEB_PORT:-3000}`, serves SPA fallback and reverse-proxies `/api` and `/socket.io` (with WebSocket upgrade headers) to `api:4000`.

Seeded credentials (documented in README & `.env.example`, default password `Password123!`):
- **Acme Corp** (`acme-support`): `admin@acme.test`, `agent@acme.test`, `viewer@acme.test` + 4 tickets
- **Globex Inc** (`globex-help`): `admin@globex.test`, `agent@globex.test`, `viewer@globex.test` + 3 tickets

---

## 7. Ordered Vertical Slices

| Slice | Scope | Key Files | Verification |
| :--- | :--- | :--- | :--- |
| **1. Foundation & Shared** | Workspace config, TS/ESLint/Prettier, `@sliqdesk/shared` domain rules, Zod schemas, Socket.IO event contracts, `.env.example` | `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `packages/shared/**`, `.env.example`, `.gitignore`, `.dockerignore` | `npm install`, `npm run build -w @sliqdesk/shared`, `npm run lint` |
| **2. DB & Server Skeleton** | Env validation, `pg` pool/tx helper, `001_initial_schema.sql`, migration runner, idempotent seed, Express factory, error handler, `/api/health` | `packages/server/src/config/env.ts`, `db/**`, `domain/errors.ts`, `http/middleware/**`, `http/routes/healthRoutes.ts`, `app.ts` | Server builds cleanly; health endpoint test passes |
| **3. Auth & Members** | Pure RBAC policies, auth & member repositories/services, cookie session middleware, `/api/auth/*` & `/api/members/*` routes | `domain/policies.ts`, `repositories/{auth,member}Repository.ts`, `services/{auth,member}Service.ts`, `http/routes/{auth,member}Routes.ts`, tests | Vitest unit tests for policies, auth & member lifecycle pass |
| **4. Tickets, Comments & SLA Domain** | Pure SLA helpers, ticket repository (filter/paginate + org scope), ticket service (transitions, ownership, comments, SLA reset/response), `/api/tickets/*` routes | `domain/sla.ts`, `repositories/ticketRepository.ts`, `services/ticketService.ts`, `http/routes/ticketRoutes.ts`, tests | Vitest unit tests for transitions, tenant scoping, closed immutability & SLA helpers pass |
| **5. Real-Time & SLA Worker** | Socket.IO server with cookie auth & org/user rooms, `RealtimePublisher` wired into services, `pgListener`, `slaRepository` (`SKIP LOCKED` + `pg_notify`), `slaService`, `slaWorker` | `realtime/**`, `repositories/slaRepository.ts`, `services/slaService.ts`, `worker/**`, `index.ts`, tests | Server builds; Vitest SLA service + policy tests pass |
| **6. React Frontend** | HTTP + Socket.IO clients, `AuthContext`, layout/badges/live SLA banner, Login/Signup, Ticket List (filters + pagination + create + live), Ticket Detail (role-aware edit + transitions + live comments), Admin Members page | `packages/client/**` | Client typecheck & production `vite build` pass |
| **7. Docker, Docs & Final Verify** | Server & client Dockerfiles, `nginx.conf`, `docker-compose.yml`, `docs/openapi.yaml`, full `README.md` (all required PDF sections), final lint/format/test/build/compose verification | `packages/server/Dockerfile`, `packages/client/{Dockerfile,nginx.conf}`, `docker-compose.yml`, `docs/openapi.yaml`, `README.md` | `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `docker compose up --build` smoke test |

---

## 8. Requirement Traceability

- `FR-1, FR-2` → Slice 3 (`authService`, `authRoutes`) + Slice 6 (`LoginPage`, `SignupPage`)
- `FR-3` → Slice 3 (`memberService`, `memberRoutes`) + Slice 6 (`MembersPage`)
- `FR-4` → Slice 2 (composite FKs + `organization_id` scoping) + Slices 3–5 (`404` on cross-org, server-only rooms)
- `FR-5 – FR-10` → Slice 4 (`ticketRepository`, `ticketService`, `ticketRoutes`) + Slice 6 (`TicketsPage`, `TicketDetailPage`)
- `FR-11` → Slice 5 (`socketServer`, `RealtimePublisher`) + Slice 6 (feature hooks)
- `FR-12` → Slice 4 (`sla.ts`) + Slice 5 (`slaRepository`, `slaService`, `slaWorker`, `pgListener`) + Slice 6 (`NotificationBanner`)
- `FR-13` → Slice 2 (`seed.ts`) + Slice 7 (README credentials)
- `FR-14` → Slice 6 (all screens, role-aware controls, live updates)
- Docker, `.env.example`, lint/format, unit tests, OpenAPI & README → Slices 1, 3–5, 7

---

## 9. Simplicity & DRY Check

- **Single source of truth**: Validation schemas, status transition map, role/priority enums, API routes, and Socket.IO event contracts live once in `@sliqdesk/shared`.
- **No unnecessary layers**: No ORM, no Redis, no DI container framework, no Redux/global store library, no heavy UI kit.
- **SOLID where it pays off**: `RealtimePublisher` and repository interfaces are plain TypeScript interfaces injected into services via constructors — trivial to read and test in 5 minutes during a review call.
- **Deliberate non-goals (documented honestly in README)**: No multi-instance Socket.IO Redis adapter, no rate limiting, no caching, no audit log, no real email — all listed as optional extras in the PDF.
