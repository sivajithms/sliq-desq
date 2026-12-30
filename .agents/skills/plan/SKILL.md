---
name: plan
description: >-
  Creates a simple, readable, SOLID and DRY architecture and implementation plan
  for the Node, React, WebSocket, and Docker stack from research findings. Use
  after research or before implementing a new application or feature.
---

# Plan

Translate the research brief into a minimal, readable, and actionable
implementation plan. Wait for user approval before writing production code.

## Steps

1. **Confirm inputs**
   - Read the research brief in `docs/research/` (if present) and `AGENTS.md`.
   - Confirm blocking open questions are resolved; if any remain, ask the user before finalizing the plan.

2. **Select the simplest fitting stack choices**
   - Confirm only what is needed (e.g., JS vs TS, Express/Fastify, `ws` vs `socket.io`, database/storage, CSS approach, test runner).
   - Record a one-line rationale for each choice. Prefer well-known, minimal tools over heavy frameworks.

3. **Design clean, SOLID & DRY architecture**
   - **Folder structure**: Propose a clear, shallow layout (e.g., `server/`, `client/`, `shared/` when sharing contracts).
   - **Single source of truth (DRY)**: Define shared locations for REST paths/types, validation schemas, WebSocket event names & payload shapes, error shapes, and config constants.
   - **Backend responsibilities (SOLID)**:
     - HTTP routes/controllers: parse, validate, call service, serialize response.
     - Services: business rules with injected collaborators (repositories, broadcaster, clock/logger).
     - Repositories: persistence only behind clean, narrow interfaces.
     - WebSocket layer: connection lifecycle, auth/room membership, message validation, event handler dispatch (registry/map rather than huge switches).
   - **Frontend responsibilities (SOLID)**:
     - API client and WebSocket client modules (isolated transport + reconnect handling).
     - Feature hooks/state (subscriptions, optimistic/live state, cleanup).
     - Focused presentational components (narrow props, loading/empty/error states).
   - **Docker setup**: Services, ports, networks, volumes, `.env.example`, health checks, and `.dockerignore`.

4. **Break work into vertical slices**
   - Order slices so the app stays runnable early (for example:
     1. Project scaffold, shared contracts, Docker Compose, health endpoint
     2. Core persistence & REST API vertical slice
     3. WebSocket event flow & server broadcast/rooms
     4. React UI screens & live WebSocket integration
     5. Edge cases, error handling, and automated verification).
   - For each slice, list exact files to create/modify and its verification command or check.

5. **Run a simplicity & DRY check**
   - Remove speculative layers, unused patterns, and premature abstractions.
   - Confirm every planned requirement traces back to an `FR-*` or NFR from research.

6. **Save and request approval**
   - Write the plan to `docs/plans/<spec-name>.md`.
   - Present a concise summary of the architecture, stack choices, slices, and any tradeoffs.
   - Ask the user to confirm before activating the `implement` skill.
