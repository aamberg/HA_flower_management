# Pre-Review Verification & Security Gate

Run these checks before committing and swapping any Issue to `status:in-review` (and run the **Docs & `AGENTS.md` Sync Check** again as a final sweep when closing a Milestone).

## A. Testing, QA & Security Audit Gate

Auto-format **before** running checks (`uv run --no-sync ruff format custom_components tests scripts` and, from `frontend/`, `pnpm exec biome format --write src/`) so formatting never wastes a QA cycle, and check whether new HTTP views or entities affect existing test-count assertions (e.g., `tests/test_http_api.py`). Follow `.agents/skills/security-audit/SKILL.md` alongside functional verification:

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
   - **Hard stop before `git commit` / `gh pr create`:** Track this as its own checklist step — do not commit, push, or open a PR for UI/2D/3D/CSS changes until it passes.
   - Launch `cd frontend && pnpm run dev` (daemon), delegate interactive inspection to the `browser` subagent, and stop the dev server afterward.
   - Confirm **zero console errors / uncaught rejections**.
   - Check both **Light & Dark themes** and **EN & DE locales** for affected UI.
   - Exercise the Issue's core user flow and verify mobile viewport ergonomics when UI layout is affected.
   - **Required report line:** Include `Browser verification: PASS (<themes>, <locales>, 0 console errors)` (or `N/A — no UI changes`) in both the PR body and chat summary so a skipped check is never silent.

## B. Self Code Review Gate

Audit `git diff main...HEAD` and `git status -s` against:

- **Architecture boundaries:** No pixel coords persisted; no R3F; no Three.js/DOM imports in `geometry/`; no API keys exposed to frontend; authenticated HTTP views (`requires_auth = True`) for all photo endpoints.
- **Resource & memory safety:** Three.js geometries/materials/render targets disposed; Pillow strips EXIF and enforces size/MIME limits; no path traversal on photo IDs.
- **Parity & localization:** `status.py` matches `MockApiClient.ts`; `en.ts` and `de.ts` have identical key sets; HACS bundle is rebuilt and clean.
- **Acceptance criteria:** Every acceptance criterion in the GitHub Issue is satisfied.

## C. Docs, `AGENTS.md` & Gotcha Memory Sync Check (Pre-Review & Milestone Close)

Check **before** moving every Issue to `status:in-review` (so doc edits are committed and reviewed on the same branch) and run a final sweep when closing a **Milestone**:

- **Avoidable-Mistake Retrospective:** If any avoidable lint, typecheck, test-harness, or PR-review mistake occurred during this task, evaluate whether future tasks would hit it again. If so, record one concise line in the fitting scoped `AGENTS.md` (`custom_components/flower_management/AGENTS.md` or `frontend/AGENTS.md`).
- **`AGENTS.md` (High-signal only — prevent prompt bloat):** Update *only* for durable, high-signal changes (new/changed architectural invariants, repo layout, tech stack, feature flags, or operational gotchas). **Never** log routine bugfixes, minor UI tweaks, or per-Issue changelogs in `AGENTS.md`.
- **`docs/ARCHITECTURE.md`:** Update whenever persisted data schemas, WS/HTTP/AI/entity contracts, or core algorithms change.
- **`docs/DECISIONS.md`:** Append a new `ADR-XXX` using [adr-template.md](./adr-template.md) for non-trivial technical or design choices.
