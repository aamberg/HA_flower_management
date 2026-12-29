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

All phase and task planning state lives on GitHub (`aamberg/HA_flower_management`). Follow `AGENTS.md` for architecture invariants, the **Branch & PR Rule** (never commit/push directly to `main`), and `BypassSandbox: true` on `gh` and mutating/network `git` commands.

## Status Markers

- **Phases (in Milestone description):** `[ ]` Not started · `[-]` In progress · `[x]` Finished
- **Issues (in active Milestone):**
  - Open (no `status:*` label) → `[ ]` Not started
  - Open + `status:in-progress` → `[-]` In progress
  - Open + `status:in-review` → `[~]` Pushed & PR open, awaiting user review
  - Closed → `[x]` Accepted & merged to `main` via PR

## Strict Rules

1. **`main` is always green, protected, and HACS-deployable.** Never commit or push directly to `main` (see `AGENTS.md`). Always use a branch, open a PR, and merge via PR only after the user accepts.
2. **Always pause for review.** Pause and ask for confirmation after planning a Milestone, creating phase Issues, or finishing & verifying any task.
3. **One task at a time.** Do not start the next Issue until the current one is accepted and merged.

---

## Startup Checklist & Decision Flow

1. Check local git state (`git status` and `git branch -a`). Skim `docs/ARCHITECTURE.md` / `docs/DECISIONS.md` if touching schemas, APIs, geometry, 3D, AI, or HA entities.
2. Inspect the active Milestone and its Issues:
   ```bash
   gh api repos/aamberg/HA_flower_management/milestones?state=open
   gh issue list --milestone "<MILESTONE_TITLE>" --state all --json number,title,state,labels
   ```
3. If the user is reporting a **bug**, read and follow [references/bugfix-flow.md](./references/bugfix-flow.md). Otherwise follow the first matching case:

### Case 1: Open Issue has `status:in-review` (`[~]`)
- Do **not** start a new task or modify code.
- Inform the user which Issue (`#<number>`) awaits review and ask whether they accept (to close and merge via PR) or want adjustments.

### Case 2: Open Issue has `status:in-progress` (`[-]`)
- Resume work on the **current git branch** (do not create a new branch).
- When finished, read and run [references/pre-review-gate.md](./references/pre-review-gate.md), commit on the branch, and push & open a PR (if none exists yet):
  ```bash
  git push -u origin <branch>
  gh pr create --fill
  ```
  *(If a PR already exists for `<branch>`, push updates to it and skip `gh pr create`.)*
- Immediately read and run [references/pr-review-loop.md](./references/pr-review-loop.md) (which outputs the **PR link** to the user right away for parallel review, runs the automated subagent review loop, and swaps the Issue to `status:in-review` once the loop finishes).

### Case 3: Open Issue with no `status:*` label (`[ ]`)
1. **Git Pre-Flight:** Run `git status --porcelain`. If dirty, **stop** and ask the user how to handle uncommitted changes. Once clean, branch off `main`:
   `git checkout main && git pull origin main && git checkout -b <type>/<issue-number>-<short-kebab-description>`
   *(Prefixes: `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`.)*
2. **Mark & Implement:** `gh issue edit <number> --add-label "status:in-progress"`. Implement only the Issue's scope.
3. **Verify, Commit, Open PR & Run Automated Review Loop:**
   - Read and run [references/pre-review-gate.md](./references/pre-review-gate.md).
   - Commit logical increments with Conventional Commits (`feat|fix|test|docs|chore(<scope>): <imperative summary>`).
   - Push the branch and open a Pull Request (`git push -u origin <branch>` and `gh pr create --fill`).
   - Read and run [references/pr-review-loop.md](./references/pr-review-loop.md) — output the **GitHub PR link**, branch/commit, and verification summary immediately while spawning the review subagent, then swap to `status:in-review` and ask for final review once the loop finishes.

### Case 4: No open Issues, but Milestone has an open `[ ]` phase
- Read and follow **Activating the Next Phase** in [references/planning.md](./references/planning.md).

### Case 5: No open Issues and no `[ ]` / `[-]` phases left (or no open Milestone)
- Tell the user all phases and tasks are complete (or no active Milestone exists) and ask if they want to close the Milestone, cut a HACS release, and/or start a new iteration.
- When closing the active Milestone:
  1. Run the final **Docs & `AGENTS.md` Sync Check** in [references/pre-review-gate.md](./references/pre-review-gate.md).
  2. Close the Milestone: `gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f state=closed`.
  3. Hand off to the **`hacs-release`** skill (`.agents/skills/hacs-release/SKILL.md`) to cut the milestone release.
- When starting a new iteration, read and follow **Starting a New Iteration** in [references/planning.md](./references/planning.md).

---

## Handling User Review Responses

- **User accepts a `status:in-review` Issue:**
  1. Close the Issue:
     ```bash
     gh issue edit <number> --remove-label "status:in-review"
     gh issue close <number> --comment "Accepted in review."
     ```
  2. Merge the open PR and sync `main`:
     ```bash
     gh pr merge --merge --delete-branch
     git checkout main && git pull origin main
     ```
     *(If no PR exists yet for `<branch>`, push and run `gh pr create --fill` before merging.)*
  3. If no open Issues remain in the active Milestone, mark the active `[-]` phase `[x]` in the Milestone description.
  4. Verify `git status` is clean, report the merged commit hash, and continue only if asked.
- **User requests changes:**
  1. Swap back to `status:in-progress`: `gh issue edit <number> --remove-label "status:in-review" --add-label "status:in-progress"`.
  2. Apply fixes on the existing branch, re-run [references/pre-review-gate.md](./references/pre-review-gate.md), commit & push to update the open PR, and run [references/pr-review-loop.md](./references/pr-review-loop.md) (which outputs the PR link immediately, runs the automated review loop, and swaps back to `status:in-review` once complete).

---

## Key Implementation Reminders (Supplement to `AGENTS.md`)

- **Schema & mock parity in the same branch:** When persisted fields, WS/HTTP payloads, or status logic change, update `docs/ARCHITECTURE.md`, backend, and `frontend/src/api/{types,MockApiClient}.ts` together.
- **HACS bundle:** Whenever `frontend/` changes, run `cd frontend && pnpm run build` so `custom_components/flower_management/frontend/flower-management-panel.js` stays in sync.
- **ADRs:** For non-trivial technical/design choices, append an `ADR-XXX` entry to `docs/DECISIONS.md` using [references/adr-template.md](./references/adr-template.md).

## On-Demand References & Related Skills

| When you need… | Read |
| --- | --- |
| QA, security audit, browser check, self-review, docs sync | [references/pre-review-gate.md](./references/pre-review-gate.md) |
| Automated subagent PR review loop (Gemini Helium, max 3 passes) | [references/pr-review-loop.md](./references/pr-review-loop.md) |
| New Milestone or Case 4 phase breakdown (`/grill-me`) | [references/planning.md](./references/planning.md) |
| Ad-hoc bug triage & fix flow | [references/bugfix-flow.md](./references/bugfix-flow.md) |
| ADR template for `docs/DECISIONS.md` | [references/adr-template.md](./references/adr-template.md) |
| Cutting a HACS SemVer release (milestone or bugfix) | `.agents/skills/hacs-release/SKILL.md` |
| Supply-chain & dependency security rules | `.agents/skills/security-audit/SKILL.md` |
