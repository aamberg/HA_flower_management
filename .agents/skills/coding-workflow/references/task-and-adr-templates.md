# Task & ADR Templates — HA Flower Management

Use these templates when adding tasks to `docs/TASKS.md` or recording architectural decisions in `docs/DECISIONS.md`.

---

## Task Entry Template (`docs/TASKS.md`)

```markdown
- [ ] **P<phase>-<num> — <Short Imperative Title>** (`<scope>`)
  - **Goal:** One-sentence outcome of the task.
  - **Acceptance Criteria:**
    - Concrete, verifiable behavior or test requirement 1
    - Concrete, verifiable behavior or test requirement 2
  - **Branch / Notes:** `feat/p<phase>-<num>-<short-slug>` *(fill in commit hash when done)*
```

---

## Architecture Decision Record Template (`docs/DECISIONS.md`)

```markdown
## ADR-XXX: <Short Decision Title>

- **Date:** YYYY-MM-DD
- **Status:** Accepted | Superseded by ADR-YYY | Proposed
- **Context:** What problem, constraint, or trade-off prompted this decision?
- **Decision:** What did we choose to do?
- **Consequences:**
  - *Positive:* What becomes easier, cleaner, or more reliable?
  - *Trade-offs / Constraints:* What limitations or invariants must we uphold going forward?
```
