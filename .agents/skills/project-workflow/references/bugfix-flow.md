# Ad-Hoc Bugfix Flow

When the user reports a bug, check the active Milestone's open Issues for `status:in-progress` or `status:in-review`:

1. **No active task (`status:in-progress` or `status:in-review`) exists:**
   - If there is an active Milestone, create a GitHub Issue (`--label bug`) in the active Milestone; otherwise create a standalone GitHub Issue (`--label bug`).
   - Follow **Git Pre-Flight** (require clean working tree, switch to `main`, create `fix/<issue-number>-<short-kebab-description>` branch).
   - Mark `status:in-progress`, fix the bug, run [pre-review-gate.md](./pre-review-gate.md), commit on the fix branch, and swap to `status:in-review`.
   - Summarize the fix and verification results and ask the user for review and merge approval.
2. **Active task exists and the bug IS related to it:**
   - Fix the bug on the **current task branch** (no new branch, no new Issue).
   - If the Issue was `status:in-review`, move back to `status:in-progress` while fixing, re-verify, commit, move back to `status:in-review`, and ask for re-review.
3. **Active task exists and the bug is UNRELATED to it:**
   - Pause and ask the user whether to add the bug as a new Issue in the active Milestone or pause and switch to a separate `fix/<issue-number>-<short-kebab-description>` branch.
