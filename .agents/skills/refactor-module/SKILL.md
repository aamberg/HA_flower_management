---
name: refactor-module
description: >-
  Audits HA Flower Management for urgent oversized monoliths ('find' mode) and
  executes behavior-preserving modular splits ('refactor this' mode) using
  Graphify, AST symbol maps, strict <= 800-line targets, PRs, and QA gates.
---

# Refactor Module (`find` & `refactor this`)

Use this skill to keep HA Flower Management modules compact (`<= 800` lines, ideally `<= 550` lines), reduce agent context/PR-review token cost, and eliminate legacy complexity exemptions without breaking behavior.

Always follow `AGENTS.md` (Branch & PR Rule — never commit directly to `main`), `.agents/skills/project-workflow/references/pre-review-gate.md`, and `.agents/skills/project-workflow/references/pr-review-loop.md`.

---

## Mode 1: `find` — Audit & Rank Urgent Refactor Candidates

Use when the user asks to find monoliths, audit technical debt, or choose what to refactor next.

1. **Measure file sizes** (never read full monoliths just to count lines):
   ```powershell
   Get-ChildItem custom_components/flower_management -Filter *.py | ForEach-Object { [PSCustomObject]@{ Lines = (Get-Content $_.FullName).Length; File = $_.Name } } | Where-Object Lines -gt 600 | Sort-Object Lines -Descending
   Get-ChildItem frontend/src -Recurse -Include *.ts,*.tsx | Where-Object FullName -notmatch '__tests__' | ForEach-Object { [PSCustomObject]@{ Lines = (Get-Content $_.FullName).Length; File = $_.FullName.Replace((Get-Location).Path + '\', '') } } | Where-Object Lines -gt 600 | Sort-Object Lines -Descending
   ```
2. **Check legacy complexity exemptions** in `pyproject.toml` (`[tool.ruff.lint.per-file-ignores]`) and `frontend/biome.json` (`noExcessiveCognitiveComplexity: "off"` overrides).
3. **Measure recent git churn** (`git log -n 40 --name-only --pretty=format:` aggregated by path) and check open issues in the active GitHub Milestone (`gh issue list --state open --json number,title,milestone`) to see which monoliths upcoming work will touch next.
4. **Check coupling via Graphify** (`graphify_rank_files`, `graphify_imports_exports`, `graphify_file_neighbors` on `aamberg/HA_flower_management`).
5. **Present a ranked shortlist** (top 3–5 candidates) with:
   - File path, line count, recent churn, complexity exemption status, and upcoming milestone overlap.
   - Proposed target split (2–4 cohesive modules, each `<= 550` lines) and backwards-compatible public API boundary.
   - Ask the user which candidate to refactor before modifying any code.

---

## Mode 2: `refactor this` — Behavior-Preserving Modular Split

Use when splitting a specific file or module group.

### Step 1: Pre-Flight & Branching
1. Check `git status --porcelain` (stop if dirty).
2. Branch off `main` (`BypassSandbox: true`):
   `git checkout main; git pull origin main; git checkout -b refactor/<short-kebab-description>`
3. Check Graphify memory (`recall(paths=[...])`) and callers (`graphify_callers` / `Select-String` across `custom_components/`, `frontend/src/`, and `tests/`) to identify **every external import** that must stay backwards-compatible (e.g., `tests/test_storage.py` importing `CARE_INFO_SCHEMA` from `websocket_api.py`).

### Step 2: Map Symbols Without Context Bloat
- For Python files, dump class/method line ranges with a lightweight `ast.parse` one-liner (`uv run --no-sync python -c ...`) instead of reading 1,500+ lines twice.
- For TypeScript files, use Graphify (`graphify_find`, `graphify_imports_exports`) or `Select-String` on `export ` / function headers.
- Only read the exact line slices you are extracting.

### Step 3: Apply Proven Repo Split Patterns

| Layer | Proven Pattern | Concrete Reference |
| --- | --- | --- |
| **Backend Coordinator / Large Class** | Domain mixins (`_Coordinator*Mixin`) in sibling modules, combined on the original public class. Add `if TYPE_CHECKING:` attribute/method stubs on each mixin so `mypy` passes strictly with zero `# type: ignore`. Extract large `if existing: ... else: ...` branches into pure module-level helpers to satisfy Ruff `C901`/`PLR0915`. | `coordinator.py` -> `coordinator_sensors.py`, `coordinator_floorplan.py`, `coordinator_plants.py` |
| **Backend WebSocket / HTTP Modules** | Extract shared Voluptuous validators & schemas into `ws_schemas.py`; group domain commands into sibling modules (`ws_floorplan.py`); re-export public symbols in `__all__` from the original entrypoint. | `websocket_api.py` -> `ws_schemas.py`, `ws_floorplan.py` |
| **Frontend API / Mock Client** | Keep client class focused on orchestration (`<= 800` lines); move storage, seed data, media/photo/blueprint helpers, and payload assembly into `frontend/src/api/mock/*`. | `MockApiClient.ts` -> `mock/{storage,seedData,payload,sensors,ai,photos,blueprint}.ts` |
| **Frontend React / Editor / Three.js** | Extract pure math/state-machine/helper modules (`*Helpers.ts`, `*Math.ts`, `*Builder.ts`) and sub-components (`<= 550` lines each); keep `geometry/` free of Three.js/DOM imports; keep CSS in `frontend/src/styles/` partials (`<= 800` lines). | `FloorplanEditor2D.tsx`, `panel.css` |

### Step 4: Strict Quality Invariants
- **Zero behavior, schema, or API changes** — all existing unit tests must pass unmodified.
- **Target module size:** `<= 550–600` lines per module (strictly `<= 800`).
- **Remove legacy exemptions:** Delete the split file's `C901`/`PLR0915` exemption in `pyproject.toml` or `noExcessiveCognitiveComplexity` override in `frontend/biome.json` once it passes cleanly.
- **Rebuild HACS bundle** (`cd frontend; pnpm run build`) whenever any file under `frontend/` changes.

### Step 5: Verify, Open PR & Run Patch-First Review Loop
1. **Auto-format first**, then run full QA per `pre-review-gate.md`:
   - Backend (repo root): `uv run --no-sync ruff format custom_components tests scripts` -> `uv run --no-sync ruff check custom_components tests scripts` -> `uv run --no-sync mypy` -> `uv run --no-sync pytest tests/ -q` -> `uv run --no-sync python scripts/security_check.py`.
   - Frontend (from `frontend/`): `pnpm exec biome format --write src/` -> `pnpm run check` -> `pnpm run build`, then from repo root `uv run --no-sync python scripts/security_check.py`.
2. Verify resulting line counts of all touched/created files (`<= 800`).
3. Commit with `refactor(<scope>): <imperative summary>`, push, and open a PR (`gh pr create --body-file -` via single-quoted PowerShell here-string).
4. Run `.agents/skills/project-workflow/references/pr-review-loop.md` (always writing the filtered `.patch` to `scratch/` when `> 400` lines, and using fresh `Gemini Helium (Medium)` on iterations 2–3).
5. Pause for user review & merge approval.
