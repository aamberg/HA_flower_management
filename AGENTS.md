# AGENTS.md — Home Assistant Flower Management

Authoritative engineering guide for AI coding agents working on **HA Flower Management**. Active phases and tasks are tracked in **GitHub Milestones & Issues** via the `gh` CLI.

---

## 1. Product Summary

**HA Flower Management** is a **HACS-compatible Home Assistant Custom Integration** (`custom_components/flower_management`) with a dedicated **Home Assistant Sidebar Panel** (`<flower-management-panel>`). Users design multi-floor home floorplans in real-world meters, place flowers and furniture in rooms/zones, track watering schedules and optional soil moisture/climate sensors, keep a chronological status-photo timeline, ask AI (`AskAI`) for plant care & health analysis, and navigate across synchronized views (**2D Editor**, **3D Architectural View**, and **Care View**).

---

## 2. Locked-In Tech Stack

Do **not** deviate from these choices without explicit user confirmation:

| Layer | Technology / Constraint |
| --- | --- |
| **HA Packaging** | HACS Custom Integration + Built-in Sidebar Panel (`panel_custom`). Pre-built bundle committed in `custom_components/flower_management/frontend/flower-management-panel.js`. Keep `manifest.json` `requirements: []`. |
| **Backend** | Python 3.12+ (`uv`, `ruff` lint/format, `mypy`, `pytest`), HA `Store` (`.storage/flower_management`), `Pillow` WebP photo pipeline under `<ha_config>/flower_management/photos/`. |
| **HA Entities** | Dynamic per-flower `sensor`, `button`, `image`; per-room/zone summary `sensor`; optional `calendar` & `todo`; services `flower_management.water_flower` and `flower_management.ask_ai`. |
| **AI (`AskAI`)** | Primary: HA `ai_task.generate_data`. Optional fallback: direct Gemini or OpenAI-compatible HTTP via Options Flow. Responses MUST match active UI language (`en` or `de`). |
| **Frontend** | TypeScript (strict) + React 19 + Vite + **vanilla `three`** + `lucide-react` (`pnpm`, `Biome` lint/format, `Vitest`). **Never use React Three Fiber (R3F).** |
| **Dev Mode & i18n** | Standalone mock mode (`pnpm run dev`) via `ApiClient` (`HaApiClient` vs `MockApiClient`). Automatic HA Light/Dark theme. All UI strings in `frontend/src/i18n/{en,de}/<domain>.ts` (re-exported by `en.ts`/`de.ts`; never hardcode). |

---

## 3. Universal Invariants

1. **Meters as Single Source of Truth**: Persist all spatial coordinates, dimensions, and flower diameters in **meters** (rounded to `0.001 m`). Never persist pixel coordinates.
2. **Multi-Floor & Placeables**: Always preserve `floors: Floor[]` and `placeables: Record<string, PlaceableItem>` across backend storage and frontend types.
3. **Status Parity**: Flower/room/zone status rules in `custom_components/flower_management/status.py` and `frontend/src/api/status.ts` MUST stay identical.
4. **Explicit State & Async Discipline**: Use discriminated unions for 3+ mutually exclusive modes/async phases; verify target identity & mounted/active state after every `await`; never leave dual-store or optimistic mutations silently diverged on error.
5. **Supply-Chain & Security**: Follow `.agents/skills/security-audit/SKILL.md` before adding/upgrading any package and during every Pre-Merge Gate. Always add deps via `uv add` / `pnpm add` (7-day release cooldown enforced; never hand-write versions from memory). Block merges on Moderate+ CVEs, `ruff S` errors, or secret/URL leaks in `scripts/security_check.py`.

---

## 4. Domain Rules, Docs & Skills Routing

| Working On | Read First |
| --- | --- |
| Frontend (2D Editor, 3D Three.js, React UI, CSS) | `frontend/AGENTS.md` |
| Backend (Coordinator, HA Entities, Photos, AskAI) | `custom_components/flower_management/AGENTS.md` |
| Schemas, APIs, ADRs, UI Spec | `docs/ARCHITECTURE.md`, `docs/UI_DESIGN.md`, `docs/DECISIONS.md` |
| Phased Planning, QA, Branching & Reviews | `.agents/skills/project-workflow/SKILL.md` |
| Dependencies, CVE Audits & HA Hardening | `.agents/skills/security-audit/SKILL.md` |
| Adding/Editing 2D/3D Furniture Items | `.agents/skills/furniture-catalog/SKILL.md` |
| Generating Product/Milestone Demo Videos | `.agents/skills/demo-video/SKILL.md` |
| Cutting a SemVer HACS Release | `.agents/skills/hacs-release/SKILL.md` |
| Auditing or Splitting Large Monolith Files | `.agents/skills/refactor-module/SKILL.md` |

### Code Discovery, Modularity & Gotcha Capture
- **Use Graphify first for exploration:** This repo is indexed in Graphify (`aamberg/HA_flower_management`). Prefer `graphify_find`, `graphify_node`, `graphify_callers`, `graphify_impact`, `graphify_tests_for`, and `recall(paths=...)` over reading entire `> 400`-line files. Always verify local lines with targeted `read_file(StartLine, EndLine)` before editing.
- **Keep modules `<= 800` lines:** Do not grow new or refactored source files past `800` lines. When touching an existing monolith (`> 800` lines), extract cohesive helpers instead of appending inline (see `.agents/skills/refactor-module/SKILL.md`).
- **Capture reusable gotchas:** Whenever an avoidable lint, typecheck, test-harness, or review mistake occurs, evaluate whether future tasks would hit it again. If yes, record it concisely in the fitting target: scoped `AGENTS.md` (`custom_components/flower_management/AGENTS.md` or `frontend/AGENTS.md`) for universal domain rules, or Graphify `remember` for file/symbol-specific gotchas.

---

## 5. Workflow, Branching & Command Execution

### Branch & Pull Request Rule (No Direct Commits to `main`)
- **Never commit or push directly to `main`** — applies to **every** change without exception (features, fixes, docs, skills, `AGENTS.md`, CI, releases).
- Always branch off `main` (`<type>/<short-kebab-description>` or `<type>/<issue-number>-<short-kebab-description>`), commit, push, open a PR (`gh pr create`), and merge into `main` **only via PR** (`gh pr merge`).

### Git, `gh` & Windows PowerShell 5.1 Rules
- **Use `BypassSandbox: true` on the first attempt** for any `gh` CLI command (network) and any Git command that mutates `.git` or accesses the network (`git add`, `git commit`, `git checkout -b`, `git switch`, `git merge`, `git branch -d`, `git push`, `git pull`, `git fetch`), as well as `pnpm install`/`add`/`remove`/`update` on Windows.
- Keep **read-only Git commands** (`git status`, `git diff`, `git log`, `git branch -a`) and **local build/lint/test commands** (`uv run --no-sync ...`, `pnpm run ...`) inside the standard sandbox (`BypassSandbox: false`). Prefix sandboxed `pnpm` commands with `$env:NPM_CONFIG_USERCONFIG = "NUL";` on Windows to avoid user-profile `.npmrc` access warnings.
- **Never pass Markdown bodies with backticks via `gh ... --body "..."` in PowerShell.** Always pipe a single-quoted here-string (`@' ... '@`) to `--body-file -` for `gh pr create`, `gh pr edit`, `gh issue create`, and `gh api`.
- On Windows PowerShell 5.1, chain commands with `;` and check `$?` / `$LASTEXITCODE` (never `&&` / `||`).
