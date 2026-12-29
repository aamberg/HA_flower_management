# Automated Subagent PR Review Loop

Run this loop immediately after pushing a branch and opening (or updating) a Pull Request for any **Issue PR** (`SKILL.md` Cases 2 & 3), **ad-hoc bugfix PR** ([bugfix-flow.md](./bugfix-flow.md)), or **user-requested revision**.

> **Skip condition:** Do **not** run this loop for mechanical HACS release version-bump PRs managed by `.agents/skills/hacs-release/SKILL.md`.

---

## Adaptive Model Selection

Always use `TypeName: "research"` (read-only sandbox, least privilege) with an explicit effort tier:

| PR Scope | `invoke_subagent` Model |
| --- | --- |
| Any code, architecture, schema, test, CI, config, or security change (`custom_components/`, `frontend/`, `tests/`, `scripts/`, `.github/`, `pyproject.toml`, `package.json`) | `Gemini Helium (High)` |
| Docs, skills, or trivial chore-only PRs (`.md` files only, no runtime/test/CI code changes) | `Gemini Helium (Medium)` |

---

## Step-by-Step Loop (Maximum 3 Review Iterations)

### Step 0: Prepare Review Context & Notify User in Parallel
1. Gather the Issue title & acceptance criteria (if tied to a GitHub Issue), the changed-file summary (`git diff --stat main...HEAD`), and a **filtered diff** that excludes generated bundles and lockfiles:
   ```powershell
   git diff main...HEAD -- . ':(exclude)custom_components/flower_management/frontend/flower-management-panel.js' ':(exclude)uv.lock' ':(exclude,glob)**/pnpm-lock.yaml'
   ```
   *(If the filtered diff exceeds ~1,500 lines, write it to `<Artifact Directory>/scratch/pr-<number>-diff.patch` or pass the `--stat` list plus a concise per-file summary and instruct the subagent to inspect changed files directly with `read_file`. Also note the current commit via `git rev-parse HEAD` as `<prev_head>` before applying any review fixups so Step 3 can compute incremental diffs.)*
2. Keep the GitHub Issue in `status:in-progress` while the automated loop runs (do **not** swap to `status:in-review` yet).
3. In the **same turn** where you call `invoke_subagent` (Step 1), output the **GitHub PR link**, branch/commit, and pre-review verification summary to the user so they can review in parallel while the subagent runs.

### Step 1: Spawn Read-Only Reviewer (`iteration = 1`)
- Call `invoke_subagent` with:
  - `TypeName: "research"`
  - `Role: "PR Code Reviewer"`
  - `Model:` `"Gemini Helium (High)"` or `"Gemini Helium (Medium)"` per the table above
  - `Prompt:` The **Initial Review Prompt** below, populated with PR number/URL, Issue acceptance criteria, changed-file summary, and filtered diff.
- Stop calling tools and wait for the subagent's report.

### Step 2: Evaluate Feedback
Read every finding returned by the subagent. Only **`BLOCKING`** and **`MAJOR`** findings trigger fixes and another iteration; **`MINOR`** findings are non-blocking (fix opportunistically if trivial, or note in the final chat summary without forcing a re-review).

1. **If `STATUS: APPROVED` (or zero `BLOCKING` / `MAJOR` findings):**
   - Break out of the loop.
   - Swap the GitHub Issue to `status:in-review` (if tied to an Issue):
     ```powershell
     gh issue edit <number> --remove-label "status:in-progress" --add-label "status:in-review"
     ```
   - Report in **chat only** (do not post automated comments on the GitHub PR) that the PR passed automated review on iteration `iteration`, including any non-blocking `MINOR` notes.
2. **If `STATUS: CHANGES_REQUESTED` and `iteration == 3`:**
   - **Stop without pushing unreviewed edits.**
   - Swap the GitHub Issue to `status:in-review` (if tied to an Issue).
   - Output in **chat only**:
     > **"There are still open comments on the PR after 3 automated review iterations."**
     followed by the list of remaining unresolved `BLOCKING` / `MAJOR` items (file/line, severity, issue, and context) for manual user review.
3. **If `STATUS: CHANGES_REQUESTED` and `iteration < 3`:**
   - Independently verify every `BLOCKING` / `MAJOR` finding against the actual codebase and Issue requirements:
     - **Legit issue:** Apply the fix, **re-run the affected checks in [pre-review-gate.md](./pre-review-gate.md)** (tests, lint, typecheck, HACS bundle rebuild if `frontend/` changed, `security_check.py`), commit with `fix(<scope>): address PR review feedback`, and push to the PR branch.
     - **False positive / out of scope:** Record a concise technical justification for why it is skipped.

### Step 3: Loop Control
- **If no code changes were pushed** (all `BLOCKING` / `MAJOR` findings were declined as false positives):
  - Break out of the loop, swap the Issue to `status:in-review` (if tied to an Issue), and report the declined findings with your technical justifications in **chat only** so the user can double-check them.
- **If code changes were pushed** (`iteration < 3`):
  - Increment `iteration` by 1.
  - Resume the **same** `research` subagent via `send_message` (using its `conversationId`) with the **Follow-Up Review Prompt** below, passing the incremental fix diff (`git diff <prev_head>..HEAD` filtered the same way) and the disposition of every prior finding.
  - Wait for the reply and repeat from **Step 2**.

---

## Subagent Prompt Templates

### Initial Review Prompt (Iteration 1)

Pass this prompt to `invoke_subagent` (`TypeName: "research"`), filling in the bracketed context blocks:

```markdown
You are a senior software engineer performing a strict, practical code review on Pull Request #<PR_NUMBER> (<PR_URL>) for HA Flower Management.

**Context:**
- Issue / Goal & Acceptance Criteria:
  <ISSUE_TITLE_AND_ACCEPTANCE_CRITERIA>
- Changed Files (`git diff --stat main...HEAD`):
  <DIFF_STAT>
- Filtered Diff (generated bundles and lockfiles excluded):
  <FILTERED_DIFF_OR_FILE_INSPECTION_NOTE>

**Instructions:**
- Read surrounding files in the repository with `read_file` before flagging any defect — never guess from diff hunks alone.
- Focus on real defects with concrete failure scenarios: bugs, edge cases, race conditions, security flaws, broken contracts, missing error handling, performance regressions, missing acceptance criteria, and violations of repository invariants:
  - Meters-only spatial persistence (no pixel coords persisted); preserve `floors` & `placeables`.
  - No React Three Fiber (R3F); no Three.js/DOM imports in `geometry/`; Three.js resources disposed.
  - `status.py` and `frontend/src/api/status.ts` parity; `en.ts` and `de.ts` identical key sets.
  - HA photo HTTP views require `requires_auth = True`; Pillow strips EXIF & enforces size/MIME/path-traversal checks; no secret/API key leaks to frontend.
  - `AGENTS.md` / `docs/ARCHITECTURE.md` / `docs/DECISIONS.md` kept accurate without bloat.
- Do NOT nitpick subjective style preferences, formatting already handled by Ruff/Biome, or suggest out-of-scope refactors.

**Severity & Status Rules:**
- `BLOCKING`: Correctness bug, security flaw, broken contract/invariant, data loss, or unmet acceptance criterion.
- `MAJOR`: Significant edge case, race condition, memory/resource leak, missing critical test, or misleading docs/workflow logic.
- `MINOR`: Non-blocking polish or optional improvement.
- Return `STATUS: CHANGES_REQUESTED` **only** if there is at least one `BLOCKING` or `MAJOR` finding.
- Return `STATUS: APPROVED` if there are zero `BLOCKING` and zero `MAJOR` findings (you may still list optional `MINOR` notes underneath).

**Output Format:**
STATUS: APPROVED | CHANGES_REQUESTED

(If findings exist, list each as:)
- **ID:** F1, F2, ...
- **File & Line:** exact path and line number(s)
- **Severity:** `BLOCKING` | `MAJOR` | `MINOR`
- **Issue:** concise explanation and concrete failure scenario
- **Suggested Fix:** concrete code or wording change
```

### Follow-Up Review Prompt (Iterations 2–3 via `send_message`)

```markdown
Iteration <ITERATION> of 3 — please re-review the updates pushed to PR #<PR_NUMBER>.

**Disposition of Prior Findings:**
<LIST_OF_FIXED_AND_DECLINED_FINDINGS_WITH_JUSTIFICATIONS>

**Incremental Fix Diff (excluding generated bundles/lockfiles):**
<INCREMENTAL_FILTERED_DIFF>

**Instructions:**
- Inspect the updated files with `read_file` as needed.
- For each prior `BLOCKING` / `MAJOR` finding (F1, F2, ...), report its status: `RESOLVED`, `STILL OPEN`, or `ACCEPTED JUSTIFICATION`.
- Only raise **new** findings if they are genuine `BLOCKING` / `MAJOR` regressions introduced by the fixup diff — do not introduce unrelated new nitpicks.
- Return `STATUS: APPROVED` if zero `BLOCKING` / `MAJOR` findings remain open; otherwise return `STATUS: CHANGES_REQUESTED` with only the still-open or newly-introduced `BLOCKING` / `MAJOR` items using the same format.
```
