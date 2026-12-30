---
name: research
description: >-
  Extracts and structures requirements from PDF specifications, briefs, and the
  existing codebase before planning. Use when the user supplies a requirement
  PDF, feature specification, or asks to research/analyze requirements for the
  Node, React, WebSocket, and Docker application.
---

# Research

Turn raw requirement documents (especially PDFs) and repository context into a
clear, traceable requirements brief. Do **not** design internals or write
application code during this step.

## Steps

1. **Read the entire PDF requirement document**
   - Use `read_file` with `DocumentOptions` to inspect all pages in chunks (never skip pages).
   - Extract `page_text` for prose/tables and include `page_image` for pages containing diagrams, flows, tables, or UI wireframes so visual details are not missed.
   - Record page numbers alongside extracted requirements for traceability.

2. **Inspect the workspace (if code already exists)**
   - Check existing directory layout, `package.json` files, Docker files, shared contracts, and `AGENTS.md`.
   - Note conventions, libraries, and constraints that new requirements must respect or extend.

3. **Extract structured requirements**
   Capture only what the spec supports (distinguish **explicit** requirements from **inferred** assumptions):
   - **Goal & Scope**: What problem the app solves, in-scope items, explicit non-goals.
   - **Actors & Roles**: User types, authentication needs, authorization boundaries.
   - **Functional Requirements**: Numbered list (`FR-1`, `FR-2`, ...) with source page references and acceptance criteria.
   - **Real-Time / WebSocket Requirements**: Events, triggers, sender/receiver scope (broadcast, room, user), payloads, ordering/ack/reconnect expectations.
   - **Data Model & State Transitions**: Core entities, key fields, relationships, lifecycle states.
   - **UI Views & States**: Pages/screens, key user actions, loading/empty/error/live-update states.
   - **Non-Functional & Runtime Requirements**: Security, validation, persistence, performance, logging, Docker/deployment constraints.

4. **Identify ambiguities and gaps**
   - List missing details, contradictions, or underspecified rules (e.g., auth method, DB choice, retention, conflict handling).
   - For each question, propose a simple default option so the user can approve quickly.

5. **Write the research brief**
   - Save to `docs/research/<spec-name>.md` (keep it concise and scannable with bullet lists and tables).
   - Include a quick traceability table mapping PDF sections/pages to requirement IDs.

6. **Validate and hand off**
   - Verify every PDF page was read and every requirement cites its source.
   - Verify no code or speculative architecture was written.
   - Summarize key findings and open questions to the user, then proceed to the `plan` skill once clarified.
