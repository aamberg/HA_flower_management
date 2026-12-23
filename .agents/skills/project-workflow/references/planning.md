# Milestone & Phase Planning Playbook

Use this playbook when breaking down a new phase (Case 4) or starting a new Milestone/iteration.

## Activating the Next Phase (Case 4)

When no open Issues exist in the active Milestone, but its description has an open `[ ]` phase:

1. Pick the next `[ ]` phase in the Milestone description and update it to `[-]` via:
   ```bash
   gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f description="..."
   ```
2. **Interview (`/grill-me` style) & Break Down into Issues:**
   - Explore the relevant codebase first for any technical details answerable from code.
   - Draft the phase's concrete working chunks (Issues) and interview the user **about each single Issue** one question at a time using `ask_question` (providing a recommended answer for each) until there is a shared understanding of each Issue's scope, UX/behavior details, edge cases, and Acceptance Criteria.
   - Once aligned, create a GitHub Issue for each chunk assigned to the Milestone:
     ```bash
     gh issue create --milestone "<MILESTONE_TITLE>" --title "..." --body "..."
     ```
     Include the agreed Acceptance Criteria in each Issue body.
3. Tell the user which phase was activated, list the created Issues, and ask for review and confirmation before starting the first Issue.

---

## Starting a New Iteration (New Milestone)

When the user asks to plan a new release/version or agrees to start a new iteration:

1. If a completed open Milestone exists, run the Docs & `AGENTS.md` Sync Check ([pre-review-gate.md](./pre-review-gate.md)) and close it to archive it:
   ```bash
   gh api -X PATCH repos/aamberg/HA_flower_management/milestones/<number> -f state=closed
   ```
2. **Interview (`/grill-me` style):** Before creating the Milestone, interview the user one question at a time using `ask_question` (providing a recommended answer for each) until there is a shared understanding of the version's main feature, scope, constraints, edge cases, and phase breakdown. Explore the codebase yourself for any technical questions that can be answered from the code.
3. **Plan (`/plan` style):** Create the new Milestone with the **Goal** and numbered phases (`1.`, `2.`, …), each marked `[ ]`, keeping each phase concise with heads-up context for later detailed task creation:
   ```bash
   gh api -X POST repos/aamberg/HA_flower_management/milestones -f title="<Version / MainFeatureName>" -f description="..."
   ```
4. Present the new Milestone and its phases to the user and ask for review before activating Phase 1.
