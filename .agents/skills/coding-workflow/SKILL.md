---
name: coding-workflow
description: >-
  End-to-end engineering workflow for HA Flower Management. Use this skill
  whenever planning, starting, implementing, verifying, committing, or
  completing any task, bugfix, milestone, or documentation update in this
  repository.
---

# HA Flower Management — Coding Workflow Skill

Follow this procedure for every unit of work so the repository stays green, traceable across multiple PCs, and aligned with `AGENTS.md` and `docs/IMPLEMENTATION_PLAN.md`.

---

## 1. Session Startup & Orientation
Before making any edits:
1. Run `git status` and `git branch -a` to confirm you are starting from a clean working tree on up-to-date `main` (or resuming an in-progress task branch).
2. Read `docs/TASKS.md` to identify the active Phase/Milestone and the next unblocked task ID (e.g., `P1-01`).
3. Skim `docs/DECISIONS.md` if your task touches architecture, data schemas, planar geometry, 3D cutaway math, AI adapters, or HA entity contracts.
4. Confirm the task's acceptance criteria from `docs/TASKS.md`, `AGENTS.md`, and `docs/IMPLEMENTATION_PLAN.md` before writing code.

---

## 2. Branching Strategy (Trunk-Based)
- **`main` is always green and HACS-deployable.** Never commit feature or fix work directly to `main`.
- Branch off `main` for every task using one of these naming patterns:
  - Feature / Phase task: `feat/p1-01-backend-scaffold` (`feat/<phase>-<num>-<short-slug>`)
  - Bugfix: `fix/<area>-<short-slug>`
  - Docs / Plan: `docs/<short-slug>`
  - Tooling / Skills / Chore: `chore/<short-slug>`
- Keep each branch focused on **one task ID** (or one tightly coupled vertical slice) so reviews stay small and revertible.

---

## 3. Implementation & Commit Discipline
- **Schema & mock parity first:** If a task adds or modifies persisted fields, WebSocket/HTTP payloads, or flower status logic, update `docs/IMPLEMENTATION_PLAN.md`, the Python backend (`storage.py` / `status.py` / `websocket_api.py`), AND the frontend types/mock (`frontend/src/api/types.ts` & `MockApiClient.ts`) in the same branch so live HA and standalone dev mode never drift.
- **Keep pure modules pure:**
  - Keep `custom_components/flower_management/status.py` pure (no HA runtime side effects).
  - Keep `frontend/src/geometry/*` (`planarGraph.ts`, `pointInPolygon.ts`, `wallCutaway.ts`) pure TypeScript with zero DOM or Three.js imports so unit tests stay fast and deterministic.
- **Meters everywhere:** Never persist pixel coordinates; store all geometry and flower dimensions in meters (rounded to `0.001 m`).
- **Keep Three.js imperative & leak-free:** Keep Three.js logic in `frontend/src/components/three/` (vanilla `three`, never R3F), and dispose all geometries, materials, textures, `WebGLRenderTarget`s, `OrbitControls`, and animation frames on rebuild/unmount.
- **i18n & HA theme hygiene:** Never hardcode user-facing strings (add keys to both `frontend/src/i18n/en.ts` and `de.ts`). Never leak global CSS outside the panel's Shadow Root / scoped container.
- **HACS bundle hygiene:** Whenever `frontend/` changes, run `cd frontend && pnpm run build` so `custom_components/flower_management/frontend/flower-management-panel.js` stays up to date on `main`.
- **Dependency & security hygiene:** Follow `.agents/skills/security-audit/SKILL.md` before adding/upgrading any package (`uv` 7-day cooldown, `pnpm` 7-day cooldown + blocked lifecycle scripts, pre-install vetting + user approval for new direct deps).
- **Atomic Conventional Commits:** Commit logical increments using:
  - `feat(<scope>): <imperative summary>` (e.g., `feat(geometry): add planar CCW room extraction and ID matching`)
  - `fix(<scope>): <imperative summary>`
  - `test(<scope>): <imperative summary>`
  - `docs(<scope>): <imperative summary>`
  - `chore(<scope>): <imperative summary>`
  - Common scopes: `backend`, `entities`, `ai`, `photos`, `ws`, `editor`, `geometry`, `3d`, `pixel`, `ui`, `i18n`, `docs`, `skill`.

---

## 4. Pre-Merge Verification & Review Gate
Before marking any task ready for merge, run both the **Testing & QA** and **Code Review** checks:

### A. Testing, QA & Security Audit Gate
Follow `.agents/skills/security-audit/SKILL.md` alongside functional verification:
1. **Backend tests, SAST & CVE audit** (whenever `custom_components/`, `tests/`, `pyproject.toml`, or `uv.lock` changed):
   ```bash
   uv run pytest tests/ -v
   uv run ruff check custom_components tests
   uv run pip-audit --strict --desc
   python3 scripts/security_check.py
   ```
2. **Frontend typecheck, unit tests, CVE audit & production HACS bundle** (whenever `frontend/` changed):
   ```bash
   cd frontend && pnpm audit --audit-level=moderate && pnpm run typecheck && pnpm test && pnpm run build
   cd .. && python3 scripts/security_check.py
   ```
   Confirm `custom_components/flower_management/frontend/flower-management-panel.js` built cleanly with zero errors and zero secret/unexpected-URL findings.
3. **Visual Browser Verification** (mandatory for any UI, 2D editor, 3D, or Pixel Scene task):
   - Launch `cd frontend && pnpm run dev` and inspect in the browser.
   - Confirm **zero console errors / uncaught rejections**.
   - Check both **Light & Dark themes** and **EN & DE locales** for affected UI.
   - Exercise the task's core user flow (e.g., meter wall editing, room detection, watering/photo timeline/AskAI, 3D room hover 80% → 30% cutaway, Pixel Scene parity).

### B. Self Code Review Gate
Audit `git diff main...HEAD` and `git status -s` against:
- **Architecture boundaries**: No pixel coords persisted; no R3F; no Three.js/DOM imports in `geometry/`; no API keys exposed to frontend; authenticated HTTP views (`requires_auth = True`) for all photo endpoints.
- **Resource & memory safety**: Three.js geometries/materials/render targets disposed; Pillow strips EXIF and enforces size/MIME limits; no path traversal on photo IDs.
- **Parity & localization**: `status.py` matches `MockApiClient.ts`; `en.ts` and `de.ts` have identical key sets; HACS bundle is rebuilt and clean.
- **Acceptance criteria**: Every acceptance criterion for the task in `docs/TASKS.md` is satisfied.

---

## 5. Task, Milestone & ADR Tracking
- **Update `docs/TASKS.md`:**
  - Mark the task `[x]` once all acceptance criteria pass, noting the branch/commit or any follow-up task discovered.
  - When all tasks in a Phase are `[x]`, mark the Phase complete in both `docs/TASKS.md` and `docs/IMPLEMENTATION_PLAN.md`.
  - When an entire Phase completes, optionally archive its detailed sub-tasks into `docs/TASKS_ARCHIVE.md` and leave a 1-line completed summary in `docs/TASKS.md` so session startup stays concise.
- **Update `docs/IMPLEMENTATION_PLAN.md` Checkpoints:**
  - *Immediate (same branch):* Update `docs/IMPLEMENTATION_PLAN.md` whenever a data schema, WebSocket/HTTP API contract, status formula, or cutaway/pixel algorithm changes.
  - *Phase Boundary (mandatory):* At the end of every Phase, sync the phase checklist, repo layout, and any evolved architectural notes.
  - *Skip* for routine bugfixes or internal refactors that do not change design, schemas, or contracts.
- **Update `docs/DECISIONS.md`:**
  - Whenever you make a non-trivial technical or design choice (library choice, geometry/cutaway math tweak, AI provider schema, storage migration, HA entity structure), append a new `ADR-XXX` entry using the template in [task-and-adr-templates.md](./references/task-and-adr-templates.md).

---

## 6. Review, Merge & Multi-PC Handoff
1. Present a concise summary to the user: what changed, exact verification commands run and their results, and any open questions.
2. **Wait for user approval** before merging into `main` (unless the user explicitly instructed autonomous merge for that task).
3. Merge to `main` (fast-forward or clean merge commit), delete the merged feature branch (`git branch -d <branch>`), and push `main` to `origin` (`git push origin main`, if a remote is configured) so GitHub and other PCs stay in sync immediately.
4. Verify `git status` is clean and report the merged/pushed commit hash.
