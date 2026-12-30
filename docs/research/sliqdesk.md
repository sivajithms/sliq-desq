# SliqDesk — Requirements Research Brief

Source: **SliqDesk: Full Stack Developer Take-Home Assignment** (7-page PDF provided in conversation).  
Confirmed stack from workspace ([AGENTS.md](file:///d:/kannan/freelance/sliqdesk/AGENTS.md)): **TypeScript**, **Node.js**, **React**, **Socket.IO**, **PostgreSQL**, **Docker & Docker Compose**.

---

## 1. Goal & Scope

- **Goal** (p. 1–2): Build **SliqDesk**, a small multi-tenant customer support desk SaaS where each company (organization/tenant) creates and works on tickets, discusses them in comments, and receives live updates — strictly isolated from every other organization.
- **Submission framing** (p. 1, 6–7): Sized for ~2 days of focused work; weighted heavily toward **System Design (25%)**, **Backend & API (25%)**, **Security & Permissions (15%)**, **Code Quality & Tests (15%)**, **Documentation & Honesty (15%)**, and **Frontend (5%)**.
- **In Scope**:
  - Accounts, organizations, login/logout, Admin member management (p. 2)
  - Strict tenant isolation & server-side RBAC (p. 3)
  - Tickets (CRUD subset, status lifecycle, filtering, pagination) & comments (p. 3)
  - Real-time updates scoped per organization (p. 3)
  - Durable, configurable SLA overdue background check + real-time notification (p. 3)
  - Functional React UI reflecting roles and live updates (p. 3)
  - Single-command `docker compose up`, `.env.example`, seed data, lint/format, unit tests, complete README (p. 4–6)
- **Out of Scope / Non-Goals** (p. 7):
  - Real email sending or cloud deployment (in-app notifications are sufficient)
  - Ready-made multi-tenant SaaS starter templates
  - Visual UI polish beyond clear, working controls
  - Optional extras (only *after* all required features are complete; p. 4): multi-instance real-time scaling, per-org rate limiting, caching, CI pipeline, integration/E2E tests, audit log

---

## 2. Actors, Roles & Permissions

Every user belongs to **one organization** with **one role** (`admin`, `agent`, `viewer`) (p. 2). All permissions must be enforced on the server; cross-organization access is strictly forbidden (p. 3, 6).

| Action | Admin | Agent | Viewer | Source |
| :--- | :---: | :---: | :---: | :--- |
| View tickets and comments | Yes | Yes | Yes | p. 3 |
| Create tickets and add comments | Yes | Yes | No | p. 3 |
| Update status, priority, and assignee | Any ticket | Assigned to them **or** unassigned | No | p. 3 |
| Manage members (add, change role, remove) | Yes | No | No | p. 3 |

> **Discrepancy resolved (p. 3):** Prose under *Tickets and comments* says "Members can add comments to a ticket", while the *Roles and permissions* table explicitly marks **Viewer = No**. The permissions table is treated as authoritative.

---

## 3. Functional Requirements

| ID | Requirement | Acceptance Criteria | Source |
| :--- | :--- | :--- | :--- |
| **FR-1** | Sign up creates org + Admin | New user submits org + user credentials; creates organization and user with `admin` role atomically. | p. 2 |
| **FR-2** | Log in and log out | Registered user can authenticate and terminate their session. Removed users cannot stay authenticated. | p. 2 |
| **FR-3** | Member management | Admin can add a member with a role, change a member's role, and remove a member within their own org. Non-admins are rejected (`403`). | p. 2–3 |
| **FR-4** | Strict tenant isolation | All ticket, comment, member, and real-time operations are scoped to the authenticated user's `organization_id`. Accessing another org's resource fails without leaking existence/data. | p. 1–3, 6 |
| **FR-5** | Create tickets | Admin/Agent creates a ticket with `title`, `description`, `priority`, optional `assignee` (must belong to same org). Initial status is `open`. Viewer rejected (`403`). | p. 2–3 |
| **FR-6** | List, filter & paginate tickets | Any org member lists only their org's tickets, filtered by `status`, `priority`, and `assignee`, with pagination metadata. | p. 3 |
| **FR-7** | View ticket & comments | Any org member views a single ticket in their org and its comments. | p. 2–3 |
| **FR-8** | Update ticket | Admin updates any open/active ticket; Agent updates only tickets assigned to them or unassigned; Viewer rejected (`403`). Can change `status`, `priority`, and `assignee` (same org). | p. 3 |
| **FR-9** | Status transition rules | Statuses are `open`, `in_progress`, `resolved`, `closed`. Defined valid transitions are enforced server-side. Once `closed`, a ticket **cannot be changed**. | p. 3 |
| **FR-10** | Add comments | Admin/Agent adds a comment to a ticket in their org. Viewer rejected (`403`). | p. 2–3 |
| **FR-11** | Real-time ticket & comment updates | Other connected members in the same org see ticket creations/updates and new comments without refreshing. Users never receive events from another org. | p. 3 |
| **FR-12** | Durable configurable SLA alert | For `high` or `urgent` tickets with no comment from an Admin or Agent within a configurable time limit (testable in minutes), flag the ticket as overdue and notify org members in real time. Must run outside the creating request and survive API restarts. | p. 3 |
| **FR-13** | Seed data | Fresh start seeds **2 organizations**, each with 1 Admin, 1 Agent, and 1 Viewer (6 users total) plus a few tickets. Seed logins are documented in the README. | p. 4 |
| **FR-14** | Frontend screens & role-aware UI | Views for Sign Up, Log In, Ticket List (filters + pagination + live updates), Ticket Detail (comments + live updates + SLA badge), and Admin Members page. Controls match user role. | p. 3 |

---

## 4. Real-Time / Socket.IO Requirements (Explicit + Inferred)

- **Explicit** (p. 3):
  - Deliver ticket changes and new comments live to other org members without page refresh.
  - Deliver SLA overdue notifications live to org members.
  - Strict org scoping: a user only ever receives events belonging to their own organization.
- **Inferred (to finalize in planning)**:
  - Authenticate Socket.IO connections before joining an org-scoped room (`org:<organizationId>`).
  - Events needed: ticket created, ticket updated, comment created, SLA overdue alert (and optional member list update event so the Admin members page updates live too, per FR-14 "all with live updates").
  - Re-verify auth/membership on reconnect; ignore client-supplied `organizationId`.

---

## 5. Data Model & State Transitions

### Core Entities (p. 2–3)
- **Organization**: `id`, `name`, `created_at`
- **User**: `id`, `organization_id`, `name`/`email`, `password_hash`, `role` (`admin` | `agent` | `viewer`), `created_at`
- **Ticket**: `id`, `organization_id`, `title`, `description`, `status` (`open` | `in_progress` | `resolved` | `closed`), `priority` (includes `high`, `urgent`; full enum to confirm), `assignee_id` (nullable, same org), `created_by`, SLA tracking fields (inferred: due/responded/overdue flag), timestamps
- **Comment**: `id`, `organization_id` (or derived via ticket FK; storing/joining consistently enforces isolation), `ticket_id`, `author_id`, `body`, `created_at`

### Lifecycle Rules (p. 3)
- Ticket statuses: `open`, `in_progress`, `resolved`, `closed`.
- Specific transition graph is left to us to define and enforce server-side.
- `closed` is strictly terminal ("a closed ticket cannot be changed").

---

## 6. Non-Functional, Tooling & Documentation Requirements

| Area | Requirement | Source |
| :--- | :--- | :--- |
| Backend framework | Node.js; **Express preferred** (used day-to-day by the team) | p. 4, 7 |
| Real-time | Socket.IO (confirmed in `AGENTS.md`, satisfies WebSockets constraint) | p. 4 |
| Database | PostgreSQL (confirmed in `AGENTS.md`, satisfies DB constraint) | p. 4 |
| Language | TypeScript (confirmed in `AGENTS.md`, recommended in PDF) | p. 4 |
| Docker | From a fresh clone, `docker compose up` starts everything with no manual steps | p. 1, 4, 6 |
| Config | `.env.example` with working defaults; zero real secrets in repo or history | p. 4, 6 |
| Code quality | Linting and formatting configured and passing | p. 4, 6 |
| Tests | Unit tests covering critical paths, runnable via one documented command | p. 4, 6 |
| Git workflow | Meaningful incremental commits (history is reviewed) | p. 1 |
| README sections | Setup (incl. seed logins, lint/test, how to trigger SLA alert), Architecture diagram, Key decisions & trade-offs, API docs (OpenAPI/Postman/endpoint list), Implementation status (`done`/`partial`/`not done`), Assumptions, Next steps (incl. 100x load), AI usage (tools, purpose, 1 rejected/corrected suggestion) | p. 2, 5 |

---

## 7. Ambiguities & Open Questions (with Recommended Defaults)

1. **Member onboarding** (p. 2 — "How a new member gets access is up to you"):
   - *Recommended default*: Admin sets `name`, `email`, `role`, and an initial password when adding a member (no email service needed; ready for immediate login).
2. **Ticket priority enum** (p. 3 mentions `high` and `urgent`, omits lower levels):
   - *Recommended default*: `low`, `medium`, `high`, `urgent` (default `medium`).
3. **Allowed status transitions** (p. 3 — "define sensible transitions"):
   - *Recommended default*:
     - `open` → `in_progress`, `resolved`, `closed`
     - `in_progress` → `open`, `resolved`, `closed`
     - `resolved` → `in_progress`, `closed`
     - `closed` → *(none — terminal, read-only)*
4. **Can comments be added to a `closed` ticket?** (p. 3 says "a closed ticket cannot be changed"):
   - *Recommended default*: Block ticket field updates *and* new comments on `closed` tickets (return `409 Conflict`) for crisp immutability.
5. **Agent editing `assignee` / self-unassigning & Org Admin removing themselves** (p. 2–3):
   - *Recommended default*: Prevent an Admin from removing or demoting the **last Admin** in an org (prevents orphaned orgs). When a member is removed, unassign their open/active tickets (set `assignee_id = null`) and revoke their active sessions. Agents may update status/priority/assignee on tickets assigned to them or unassigned (assignee must be a valid member of the same org, or `null`).
6. **Authentication mechanism** (unspecified):
   - *Recommended default*: `httpOnly`, `SameSite=Lax` cookie backed by a **server-side session table in PostgreSQL** (opaque random token, hashed in DB) — supports instant revocation on logout/member removal and always reads the user's *current* role from DB.
7. **SLA background processing** (p. 3 — must survive API restarts):
   - *Recommended default*: **PostgreSQL-backed SLA worker** (persisted `sla_due_at`, `sla_overdue_at` columns; periodic poller inside a dedicated worker or background loop using `FOR UPDATE SKIP LOCKED` + idempotent update). No Redis required, survives API restarts, and works cleanly if scaled later. Note: verify whether adding a comment on a `high`/`urgent` ticket before deadline satisfies SLA permanently (default: yes — record `first_agent_response_at` on the first Admin/Agent comment; changing a `low`/`medium` ticket to `high`/`urgent` starts the SLA timer from that update).
8. **Optional extras** (p. 4):
   - *Recommended default*: Complete 100% of required features + unit tests + OpenAPI/endpoint docs first; skip optional extras (Redis adapter, rate limiting, caching, audit log) unless requested afterward.
9. **HTTP Framework**:
   - *Recommended default*: **Express 5** (or Express 4 if preferred for Socket.IO/ecosystem stability — Express 4 + TypeScript is very widely familiar and matches the PDF's preference).

---

## 8. PDF Traceability Matrix

| PDF Page | Section | Mapped IDs / Sections |
| :--- | :--- | :--- |
| p. 1 | Overview, Timeline & logistics | §1 Goal & Scope, §6 Tooling (Git history, Docker) |
| p. 2 | AI tools, Product concepts, Accounts & orgs | §1, FR-1 – FR-3, §5 Entities, §6 README (AI usage) |
| p. 3 | Roles & permissions, Tickets & comments, Real-time, Background processing, Frontend | §2 RBAC, FR-4 – FR-12, FR-14, §4 Real-time, §5 Lifecycle |
| p. 4 | Technical requirements, Optional extras | §1 Non-goals, FR-13 Seed data, §6 Tooling & Quality |
| p. 5 | Documentation & submission | §6 README required sections |
| p. 6 | Submission checklist, Evaluation criteria | §1 Weighting, FR-4 Hard disqualifier, §6 Quality |
| p. 7 | Review call, FAQ | §1 Scope, §6 Express preference & no external email/cloud |
