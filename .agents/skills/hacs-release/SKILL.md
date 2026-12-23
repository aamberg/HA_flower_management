---
name: hacs-release
description: >-
  Cuts a SemVer HACS release for HA Flower Management: bumps versions across
  manifest.json, pyproject.toml, and frontend/package.json, verifies via PR to
  main, drafts What's Changed + Full Changelog release notes (milestone or
  bugfix), tags vX.Y.Z, and publishes the GitHub Release. Use when cutting a
  new release, publishing a bugfix patch, or finishing a Milestone.
---

# Cutting a HACS Release (SemVer)

HACS detects Home Assistant updates from **GitHub Releases** tagged with SemVer (`vX.Y.Z`, or `vX.Y.Z-beta.1` for pre-releases). Follow `AGENTS.md` for `BypassSandbox: true` on `gh` and mutating/network `git` commands, and never commit or push directly to `main`.

## 1. Bump Version in All 3 Synced Files

Create a release branch off clean `main` (`git checkout main && git pull origin main && git checkout -b chore/release-vX.Y.Z`) and update the version string in all 3 files (kept in sync by `scripts/security_check.py`):

- `custom_components/flower_management/manifest.json` (`"version"`)
- `pyproject.toml` (`[project].version`)
- `frontend/package.json` (`"version"`)

## 2. Verify, Commit & Open PR

- Run `python3 scripts/security_check.py` (verifies SemVer format & version parity) and run the relevant backend/frontend verification commands from `.agents/skills/project-workflow/references/pre-review-gate.md`.
- Commit on the release branch (`chore(release): bump version to X.Y.Z`), push (`git push -u origin chore/release-vX.Y.Z`), and open a Pull Request (`gh pr create --fill`).

## 3. Draft Release Notes

Do **not** rely on `--generate-notes` alone (PR-less or squashed commits can omit entries and leave only the compare link).

1. Find the previous release tag (`git describe --tags --abbrev=0` before creating the new tag, or `gh release list --limit 1`).
2. Compose a **`## What's Changed`** section at the top and a **`**Full Changelog**`** link at the bottom:
   - **Milestone release (`vX.Y.0` / completed Milestone):** list all important changes from the completed milestone (gather with `gh issue list --milestone "<MILESTONE_TITLE>" --state closed --json number,title,labels`), referencing issue numbers (`#<number>`).
   - **Bugfix / patch release (`vX.Y.Z`):** list only the latest issue(s) fixed since the previous release tag, referencing issue numbers (`#<number>`).
3. Template:
   ```markdown
   ## What's Changed
   * <concise summary of important change / fix> (#<number>)
   * ...

   **Full Changelog**: https://github.com/aamberg/HA_flower_management/compare/<PREV_TAG>...vX.Y.Z
   ```
   *(If there is no previous tag yet, use `.../commits/vX.Y.Z` for the Full Changelog link.)*

## 4. Pause for User Confirmation

Before merging, tagging, or publishing, present:
- The open version-bump PR link and verification summary
- The drafted `## What's Changed` + `**Full Changelog**` release notes

Wait for the user to confirm (or request edits).

## 5. Merge PR, Tag & Publish GitHub Release

Once confirmed:

```bash
gh pr merge --merge --delete-branch
git checkout main && git pull origin main
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin vX.Y.Z
gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <path-to-notes.md>
```

- Add `--prerelease` for beta/RC tags (e.g., `v0.2.0-beta.1`).
- Delete any temporary notes file afterwards (or pass `--notes "..."` directly for short bugfix releases).
- Report the published GitHub Release URL to the user.
