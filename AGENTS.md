# Project Guidelines

This repository hosts a fullstack application built with **TypeScript**, **Node.js**, **React**, **Socket.IO**, **PostgreSQL**, and **Docker**.

## Confirmed Tech Stack

- **Language**: TypeScript (strict mode, shared types between client and server)
- **Backend**: Node.js + TypeScript
- **Frontend**: React + TypeScript
- **Real-time**: Socket.IO (`socket.io` / `socket.io-client`) with typed event maps
- **Database**: PostgreSQL (parameterized queries / versioned migrations)
- **Containers**: Docker & Docker Compose (app + PostgreSQL)

## Core Engineering Principles

1. **Readable & Simple**
   - Prefer clear, descriptive names, shallow nesting, and small single-purpose functions.
   - Keep data flow explicit; avoid clever one-liners and premature abstractions.
   - Add only dependencies and layers that solve a real requirement.

2. **SOLID**
   - **Single Responsibility**: Separate HTTP routing, WebSocket transport, business logic (services), persistence (repositories), and React UI vs. state/effects (hooks/clients).
   - **Open/Closed**: Extend behavior via handler registries, strategies, or composition rather than sprawling conditionals.
   - **Liskov Substitution**: Keep adapters/implementations faithful to the contracts callers expect.
   - **Interface Segregation**: Pass narrow props, focused hook return values, and minimal service dependencies.
   - **Dependency Inversion**: Inject collaborators (repositories, loggers, clocks, API/socket clients) into services and components so logic stays decoupled and testable.

3. **DRY (Pragmatic)**
   - Keep REST contracts, WebSocket event names/payloads, validation schemas, and shared constants in a single source of truth.
   - Reuse shared helpers instead of duplicating business rules across client, server, and sockets.
   - Extract generic utilities only when real duplication exists; two clear lines beat a fragile abstraction.

## Layering & Stack Conventions

- **Node.js backend**: `routes`/`controllers` (parse & respond) → `services` (business rules) → `repositories` (PostgreSQL access via parameterized queries). Validate external input at the boundary, centralize error handling, and support graceful shutdown (HTTP + Socket.IO + PostgreSQL pool).
- **React frontend**: Organize by feature/domain. Keep API and Socket.IO transport in dedicated clients/hooks, and keep components small and focused on rendering. Always handle loading, empty, error, and socket cleanup/reconnect states.
- **Socket.IO**: Define shared typed event contracts (`ServerToClientEvents`, `ClientToServerEvents`) between client and server. Validate incoming payloads on the server, authorize room/channel access, and return structured errors/acks.
- **PostgreSQL**: Manage schema changes through explicit, repeatable migrations, keep SQL inside repositories, and avoid leaking database row shapes directly into API responses or UI components.
- **Docker**: Use minimal multi-stage Dockerfiles, `.dockerignore`, `.env.example`, health checks (including PostgreSQL readiness), and a straightforward `docker-compose.yml`. Never commit real secrets.

## Delivery Workflow

Use the workspace skills in order for new requirements and features:
1. `research` — extract and structure requirements from the PDF/spec and repo.
2. `plan` — design the minimal SOLID/DRY architecture, contracts, and vertical slices for approval.
3. `implement` — build, self-review, and verify the approved plan slice by slice.
