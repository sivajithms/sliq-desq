---
name: implement
description: >-
  Implements an approved plan in small, verified vertical slices for Node,
  React, WebSocket, and Docker while enforcing readability, simplicity, SOLID,
  and DRY principles. Use once the user approves an implementation plan.
---

# Implement

Execute an approved plan cleanly, one vertical slice at a time, verifying each
slice before moving on.

## Steps

1. **Load context**
   - Read `AGENTS.md` and the approved plan in `docs/plans/`.
   - If the plan is missing or unapproved, pause and run `plan` first.

2. **Implement slice by slice**
   For each slice in the approved plan:
   - **Shared contracts first (DRY)**: Add/update event names, payload schemas, validation rules, error formats, and route constants in one place.
   - **Backend (Node.js)**:
     - Implement repository → service → HTTP route / WebSocket handler in that order.
     - Validate all external HTTP and WebSocket inputs at the boundary.
     - Inject dependencies into services/handlers; avoid hidden module-level singletons for mutable state.
     - Use centralized error handling and graceful shutdown hooks for HTTP, WebSocket, and DB connections.
   - **Frontend (React)**:
     - Put HTTP calls and WebSocket logic in dedicated client/hook modules, never scattered inside presentational components.
     - Clean up WebSocket listeners/connections on unmount and handle reconnects and stale state cleanly.
     - Render explicit loading, empty, error, and connected/disconnected states.
   - **Docker**:
     - Keep Dockerfiles minimal and multi-stage where appropriate; include `.dockerignore`, `.env.example`, and health checks in `docker-compose.yml`.
     - Ensure environment variables are validated on startup with clear error messages.

3. **Self-review each slice before proceeding**
   - **Readable**: Clear names, short focused functions, shallow nesting, no dead code or stray debug logs.
   - **Simple**: Smallest change that satisfies the slice; no unrequested features or extra libraries.
   - **SOLID**: Each module has one clear responsibility; transport, business logic, persistence, and UI remain decoupled.
   - **DRY**: No duplicated event strings, validation logic, config defaults, or copy-pasted business rules.

4. **Verify concretely**
   - Run available checks: linter, typecheck (if TS), unit/integration tests, and production builds for both server and client.
   - When Docker is available, run `docker compose config` and build/start the stack; confirm health checks, key REST endpoints, and live WebSocket message flow.
   - Check that no secrets, temp files, or unintended edits remain in the workspace.
   - If any check cannot run in the environment, state the exact gap instead of assuming it passed.

5. **Report clearly**
   - Summarize what was implemented (linked to the files created/modified).
   - List exact verification commands run and their results.
   - Note any deviations from the plan and provide concise local + Docker run instructions.
