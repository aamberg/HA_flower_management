---
name: project-workflow
description: >-
  Manages phased planning, task execution, git branching, QA/security gates, and
  user review workflow for HA Flower Management using GitHub Milestones and
  Issues via the `gh` CLI. Use this skill whenever starting work on the project,
  continuing the next task or phase, reviewing completed tasks, handling
  bugfixes, or planning a new version iteration.
---

# Project Workflow (GitHub Milestones & Issues via `gh`)

Follow this iterative workflow for all feature, fix, refactor, and documentation work in **HA Flower Management**.
All phase and task planning state lives on GitHub (`aamberg/HA_flower_management`) so it stays synced across devices without polluting code branches.

## Core Mapping

- `AGENTS.md` — Authoritative architecture, invariants, and build/test conventions.
- `docs/ARCHITECTURE.md` — Living technical specification (data schema, WS/HTTP/AI/entity contracts, and core algorithms).
- `docs/DECISIONS.md` — Architecture Decision Records (`ADR-XXX`) for non-trivial technical choices.
- **Active GitHub Milestone** — High-level roadmap for the current version/iteration. Its description holds the **Goal** and numbered **Phases** (`1.`, `2.`, …) with concise heads-up notes.
- **Issues in the Active Milestone** — Detailed working chunks for the currently active phase.
- **Closed Milestones** — Completed iterations archived automatically on GitHub.

## Status Markers

### Phases (in the Milestone Description)
- `[ ]` — Not started
- `[-]` — Currently working on
- `[x]` — Finished (all tasks in this phase accepted/closed)

### Tasks (GitHub Issues in the Active Milestone)
- **Open (no `status:*` label)** — `[ ]` Not started
- **Open + label `status:in-progress`** — `[-]` Currently working on
- **Open + label `status:in-review`** — `[~]` Finished, committed on feature branch, waiting for user review
- **Closed** — `[x]` Accepted / merged to `main`

> **Label setup:** If `status:in-progress` or `status:in-review` labels do not exist in the repo yet, create them once with `gh label create`:
> - `gh label create "status:in-progress" --color "FBCA04" --description "Task is currently in progress"`
> - `gh label create "status:in-review" --color "0E8A16" --description "Task is finished and awaiting user review"`

## Strict Rules

1. **`main` is always green, protected, and HACS-deployable.** Never commit or push directly to `main` — this applies to **all** changes, including ad-hoc edits to skills, docs, `AGENTS.md`, CI/config, or releases. Always create a branch off `main`, commit atomic conventional commits on that branch, open a Pull Request, and merge into `main` via PR only after the user accepts.
2. **Always pause for review.** After creating/updating a Milestone's phases, after creating task Issues for a new phase, and after finishing & verifying any task, summarize what was done and ask the user for review and confirmation before merging or continuing.
3. **One task at a time.** Do not start the next task Issue until the user has explicitly accepted the current one (and it has been merged/pushed).
4. **Network & git-lock commands:** `gh` API calls require network access, and mutating/network `git` commands (`git add`, `git commit`, `git checkout`, `git switch`, `git merge`, `git branch -d`, `git push`, `git pull`, `git fetch`) fail in the sandbox on this symlinked workspace. Run those with `BypassSandbox: true` on the first attempt; keep read-only `git` (`git status`, `git diff`, `git log`) and all build/test commands (`uv`, `pnpm`, `python3`) inside the standard sandbox (`BypassSandbox: false`).

---

## Startup Checklist & Decision Flow

Whenever you start working:
1. Read `AGENTS.md` (and skim `docs/ARCHITECTURE.md` / `docs/DECISIONS.md` if touching schemas, APIs, geometry, 3D, AI, or HA entities).
2. Check local git state (`git status` and `git branch -a`).
3. Inspect the active (open) Milestone and its Issues:
   - List open milestones: `gh api repos/aamberg/HA_flower_management/milestones?state=open`
   - List issues in the active milestone: `gh issue list --milestone "<MILESTONE_TITLE>" --state all --json number,title,state,labels`
4. If the user is reporting a **bug**, follow the **Ad-Hoc Bugfix Flow** below. Otherwise, follow the first matching case:

### Case 1: An open Issue has label `status:in-review` (`[~]`)
- Do **not** start a new task or modify code.
- Inform the user which Issue (`#<number>`) is awaiting review and ask whether they accept the changes (to close, merge to `main`, and push) or want adjustments.

### Case 2: An open Issue has label `status:in-progress` (`[-]`)
- Resume work on that Issue on the **current git branch** (do not create a new branch).
- When finished, run the **Pre-Review Verification & Security Gate**, commit on the feature branch, and swap the label to `status:in-review`:
  `gh issue edit <number> --remove-label "status:in-progress" --add-label "status:in-review"`
- Summarize the changes, verification results, and branch/commit, and ask the user for review.

### Case 3: There is an open Issue with no `status:*` label (`[ ]`)
1. **Git Pre-Flight:**
   - Run `git status --porcelain`.
   - If the working tree has uncommitted or untracked changes (excluding gitignored files), **stop** and ask the user how to handle them before creating the next task branch.
   - Once clean, switch to `main` (`git checkout main`) and create a new branch off `main`:
     `git checkout -b <type>/<issue-number>-<short-kebab-description>`
   - Standard prefixes: `feat/`, `fix/`, `refactor/`, `chore/`, `docs/` (e.g., `feat/12-window-decorations`).
2. **Mark & Implement:**
   - Add `status:in-progress`: `gh issue edit <number> --add-label "status:in-progress"`
   - Implement only the scope of that Issue, following the **Implementation Discipline** below.
3. **Verify, Commit & Request Review:**
   - Run the **Pre-Review Verification & Security Gate** below.
   - Commit logical increments on the feature branch using Conventional Commits:
     - `feat(<scope>): <imperative summary>`
     - `fix(<scope>): <imperative summary>`
     - `test(<scope>): <imperative summary>`
     - `docs(<scope>): <imperative summary>`
     - `chore(<scope>): <imperative summary>`
     - Common scopes: `backend`, `entities`, `ai`, `photos`, `ws`, `editor`, `geometry`, `3d`, `pixel`, `ui`, `i18n`, `docs`, `skill`.
   - Swap label to `status:in-review`:
     `gh issue edit <number> --remove-label "status:in-progress" --add-label "status:in-review"`
   - Report what changed, which branch/commit was created, exact verification results, and ask the user for review and merge approval.

### Case 4: No open Issues in the active Milestone, but the Milestone description has an open `[ ]` phase
1. Pick the next `[ ]` phase in the Milestone description and update it to `[-]` via `gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f description=...`.
2. **Interview (`/grill-me` style) & Break Down into Issues:** Explore the relevant codebase first for any technical details answerable from code. Draft the phase's concrete working chunks (Issues) and interview the user **about each single Issue** one question at a time using `ask_question` (providing a recommended answer for each) until there is a shared understanding of each Issue's scope, UX/behavior details, edge cases, and Acceptance Criteria. Once aligned, create a GitHub Issue for each chunk assigned to the Milestone (`gh issue create --milestone "<MILESTONE_TITLE>" --title "..." --body "..."`), including the agreed Acceptance Criteria in each Issue body.
3. Tell the user which phase was activated, list the created Issues, and ask for review and confirmation before starting the first Issue.

### Case 5: No open Issues and no `[ ]` / `[-]` phases left (or no open Milestone exists)
- Tell the user that all phases and tasks are complete (or no active Milestone exists).
- Ask if they would like to close the finished Milestone (if open), cut a HACS release, and start a new iteration.
- When closing the active Milestone:
  1. Run a final **Docs & `AGENTS.md` Sync Check** (see below) across the milestone's changes before archiving it.
  2. Close the Milestone:
     `gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f state=closed`
  3. Start the **Cutting a HACS Release (SemVer)** section below for the completed milestone.

---

## Ad-Hoc Bugfix Flow

When the user reports a bug, check the active Milestone's open Issues for `status:in-progress` or `status:in-review`:

1. **No active task (`status:in-progress` or `status:in-review`) exists:**
   - If there is an active Milestone, create a GitHub Issue (`--label bug`) in the active Milestone; otherwise create a standalone GitHub Issue (`--label bug`).
   - Follow **Git Pre-Flight** (require clean working tree, switch to `main`, create `fix/<issue-number>-<short-kebab-description>` branch).
   - Mark `status:in-progress`, fix the bug, run the **Pre-Review Verification & Security Gate**, commit on the fix branch, and swap to `status:in-review`.
   - Summarize the fix and verification results and ask the user for review and merge approval.
2. **Active task exists and the bug IS related to it:**
   - Fix the bug on the **current task branch** (no new branch, no new Issue).
   - If the Issue was `status:in-review`, move back to `status:in-progress` while fixing, re-verify, commit, move back to `status:in-review`, and ask for re-review.
3. **Active task exists and the bug is UNRELATED to it:**
   - Pause and ask the user whether to add the bug as a new Issue in the active Milestone or pause and switch to a separate `fix/<issue-number>-<short-kebab-description>` branch.

---

## Handling User Review Responses

- **User accepts a `status:in-review` Issue:**
  1. Close the Issue and remove `status:in-review`:
     ```bash
     gh issue edit <number> --remove-label "status:in-review"
     gh issue close <number> --comment "Accepted in review."
     ```
  2. Push the feature branch, open a Pull Request, merge it into `main` via PR (deleting the remote/local branch), and sync local `main`:
     ```bash
     git push -u origin <branch>
     gh pr create --fill
     gh pr merge --merge --delete-branch
     git checkout main && git pull origin main
     ```
     *(If a PR already exists for `<branch>`, skip `gh pr create` and merge that PR. Note: `main` is branch-protected, so direct pushes to `main` are rejected.)*
  3. Check if any open Issues remain in the active Milestone. If none remain, update the active `[-]` phase in the Milestone description to `[x]`.
  4. Verify `git status` is clean and report the merged/pushed commit hash. If the user also asked to continue, proceed to the next step in the Startup Checklist.
- **User requests changes on a `status:in-review` Issue:**
  1. Swap the label back to `status:in-progress`:
     `gh issue edit <number> --remove-label "status:in-review" --add-label "status:in-progress"`
  2. Apply the requested changes on the existing task branch, re-run verification, and commit.
  3. Swap back to `status:in-review` and ask for re-review.

---

## Starting a New Iteration (New Milestone)

When the user asks to plan a new release/version or agrees to start a new iteration:
1. If a completed open Milestone exists, close it to archive it:
   `gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f state=closed`
2. **Interview (`/grill-me` style):** Before creating the Milestone, interview the user one question at a time using `ask_question` (providing a recommended answer for each) until there is a shared understanding of the version's main feature, scope, constraints, edge cases, and phase breakdown. Explore the codebase yourself for any technical questions that can be answered from the code.
3. **Plan (`/plan` style):** Create the new Milestone (`gh api -X POST repos/aamberg/HA_flower_management/milestones -f title="<Version / MainFeatureName>" -f description="..."`) with the **Goal** and numbered phases (`1.`, `2.`, …), each marked `[ ]`, keeping each phase concise with heads-up context for later detailed task creation.
4. Present the new Milestone and its phases to the user and ask for review before activating Phase 1.

---

## Implementation Discipline (HA Flower Management)

- **Schema & mock parity first:** If an Issue adds or modifies persisted fields, WebSocket/HTTP payloads, or flower status logic, update `docs/ARCHITECTURE.md`, the Python backend (`storage.py` / `status.py` / `websocket_api.py`), AND the frontend types/mock (`frontend/src/api/types.ts` & `MockApiClient.ts`) in the same branch so live HA and standalone dev mode never drift.
- **Keep pure modules pure:**
  - Keep `custom_components/flower_management/status.py` pure (no HA runtime side effects).
  - Keep `frontend/src/geometry/*` (`planarGraph.ts`, `pointInPolygon.ts`, `wallCutaway.ts`) pure TypeScript with zero DOM or Three.js imports so unit tests stay fast and deterministic.
- **Meters everywhere:** Never persist pixel coordinates; store all geometry and flower dimensions in meters (rounded to `0.001 m`).
- **Keep Three.js imperative & leak-free:** Keep Three.js logic in `frontend/src/components/three/` (vanilla `three`, never R3F), and dispose all geometries, materials, textures, `WebGLRenderTarget`s, `OrbitControls`, and animation frames on rebuild/unmount.
- **i18n & HA theme hygiene:** Never hardcode user-facing strings (add keys to both `frontend/src/i18n/en.ts` and `de.ts`). Never leak global CSS outside the panel's Shadow Root / scoped container.
- **HACS bundle hygiene:** Whenever `frontend/` changes, run `cd frontend && pnpm run build` so `custom_components/flower_management/frontend/flower-management-panel.js` stays up to date on `main`.
- **Dependency & security hygiene:** Follow `.agents/skills/security-audit/SKILL.md` before adding/upgrading any package (`uv` 7-day cooldown, `pnpm` 7-day cooldown + blocked lifecycle scripts, pre-install vetting + user approval for new direct deps).
- **ADRs (`docs/DECISIONS.md`):** Whenever you make a non-trivial technical or design choice (library choice, geometry/cutaway math tweak, AI provider schema, storage migration, HA entity structure), append a new `ADR-XXX` entry using [adr-template.md](./references/adr-template.md).

---

## Pre-Review Verification & Security Gate

Run these checks before committing and swapping any Issue to `status:in-review`:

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
3. **Visual Browser Verification** (mandatory for any UI, 2D editor, 3D, or Pixel Scene Issue):
   - Launch `cd frontend && pnpm run dev` and inspect in the browser.
   - Confirm **zero console errors / uncaught rejections**.
   - Check both **Light & Dark themes** and **EN & DE locales** for affected UI.
   - Exercise the Issue's core user flow and verify mobile viewport ergonomics when UI layout is affected.

### B. Self Code Review Gate
Audit `git diff main...HEAD` and `git status -s` against:
- **Architecture boundaries**: No pixel coords persisted; no R3F; no Three.js/DOM imports in `geometry/`; no API keys exposed to frontend; authenticated HTTP views (`requires_auth = True`) for all photo endpoints.
- **Resource & memory safety**: Three.js geometries/materials/render targets disposed; Pillow strips EXIF and enforces size/MIME limits; no path traversal on photo IDs.
- **Parity & localization**: `status.py` matches `MockApiClient.ts`; `en.ts` and `de.ts` have identical key sets; HACS bundle is rebuilt and clean.
- **Acceptance criteria**: Every acceptance criterion in the GitHub Issue is satisfied.
- **Docs & `AGENTS.md` Sync Check (Pre-Review & Milestone Close):**
  - Check **before** moving every Issue to `status:in-review` (so doc edits are committed and reviewed on the same branch) and run a final sweep when closing a **Milestone**:
  - **`AGENTS.md` (High-signal only — prevent prompt bloat):** Update *only* for durable, high-signal changes (new/changed architectural invariants, repo layout, tech stack, feature flags, or operational gotchas). **Never** log routine bugfixes, minor UI tweaks, or per-Issue changelogs in `AGENTS.md`.
  - **`docs/ARCHITECTURE.md`:** Update whenever persisted data schemas, WS/HTTP/AI/entity contracts, or core algorithms change.
  - **`docs/DECISIONS.md`:** Append a new `ADR-XXX` for non-trivial technical or design choices.

---

## Cutting a HACS Release (SemVer)

HACS detects Home Assistant updates from **GitHub Releases** tagged with SemVer (`vX.Y.Z`, or `vX.Y.Z-beta.1` for pre-releases). When ready to publish a new version:

1. **Bump version in all 3 files** (kept in sync by `scripts/security_check.py`):
   - `custom_components/flower_management/manifest.json` (`"version"`)
   - `pyproject.toml` (`[project].version`)
   - `frontend/package.json` (`"version"`)
2. **Verify & merge to `main` via PR**:
   - Run `python3 scripts/security_check.py` (verifies SemVer format & version parity), plus the full backend/frontend verification gate.
   - Commit on a branch (e.g. `chore(release): bump version to X.Y.Z`), push the branch, open a PR (`gh pr create`), merge via PR (`gh pr merge --merge --delete-branch`), and sync local `main` (`git checkout main && git pull origin main`).
3. **Draft release notes** (do not rely on `--generate-notes` alone, because direct merges to `main` omit PR entries and leave only the compare link):
   - Find the previous release tag (`git describe --tags --abbrev=0` before creating the new tag, or `gh release list --limit 1`).
   - Put a **`## What's Changed`** section at the top and a **`**Full Changelog**`** compare link at the bottom:
     - **Milestone release:** list all important changes from the completed milestone (gather with `gh issue list --milestone "<MILESTONE_TITLE>" --state closed --json number,title,labels`), referencing issue numbers (`#<number>`).
     - **Bugfix / patch release:** list only the latest issue(s) fixed since the previous release tag, referencing issue numbers (`#<number>`).
   - Template:
     ```markdown
     ## What's Changed
     * <concise summary of important change / fix> (#<number>)
     * ...

     **Full Changelog**: https://github.com/aamberg/HA_flower_management/compare/<PREV_TAG>...vX.Y.Z
     ```
     *(If there is no previous tag yet, use `.../commits/vX.Y.Z` for the Full Changelog link.)*
4. **Tag & publish GitHub Release** using the drafted notes:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin vX.Y.Z
   gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <path-to-notes.md>
   ```
   *(Add `--prerelease` for beta/RC tags like `v0.2.0-beta.1`, and delete any temporary notes file afterwards. You can also omit `--notes-file` and pass `--notes "..."` for short bugfix releases.)*
