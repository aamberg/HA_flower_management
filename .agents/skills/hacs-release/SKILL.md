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

## 1. Pre-Flight & Bump Version in All 3 Synced Files

Confirm `main` is clean and up to date (`git status --porcelain` must be empty), then create a release branch off `main` (`git checkout main && git pull origin main && git checkout -b chore/release-vX.Y.Z`) and update the version string in all 3 files (kept in sync by `scripts/security_check.py`):

- `custom_components/flower_management/manifest.json` (`"version"`)
- `pyproject.toml` (`[project].version`)
- `frontend/package.json` (`"version"`)

## 2. Verify, Commit, Open PR & Wait for PR Checks

- Run `python3 scripts/security_check.py` (verifies SemVer format & version parity) and run the relevant backend/frontend verification commands from `.agents/skills/project-workflow/references/pre-review-gate.md`.
- Commit on the release branch (`chore(release): bump version to X.Y.Z`), push (`git push -u origin chore/release-vX.Y.Z`), and open a Pull Request (`gh pr create --fill`).
- Wait for **all PR CI checks** to finish green before requesting confirmation to merge:
  ```bash
  gh pr checks --watch --fail-fast
  ```
  - Optional skipped jobs (such as `hacs` on a private repository) count as passing when the overall workflow conclusion is `success`.
  - If any check fails or is cancelled, **stop** and report the failing check/run URL — do not proceed to merge, tag, or publish.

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

## 5. Merge PR, Wait for `main` CI, Tag, Wait for Tag CI & Publish Release

Never skip a CI gate. Once confirmed:

1. **Merge the version-bump PR and sync clean `main`:**
   ```bash
   gh pr merge --merge --delete-branch
   git checkout main && git pull origin main
   ```
   Confirm `git status --porcelain` is empty.

2. **Wait for `main` push CI to pass before tagging:**
   Look up the workflow run for `main` matching the current `HEAD` SHA (`gh rev-parse HEAD`). GitHub Actions may take a few seconds to register the run after merge/push — if `gh run list` returns empty, wait briefly and re-check:
   ```bash
   gh run list --branch main --commit <HEAD_SHA> --limit 5 --json databaseId,name,status,conclusion,url
   gh run watch <MAIN_RUN_ID> --exit-status
   ```
   - Treat `skipped` jobs (e.g., `hacs` on a private repo) as passing when overall conclusion is `success`.
   - If any job fails or is cancelled, **stop immediately**, report the run URL and failing job, and do **not** create the tag or publish the release.

3. **Create and push the annotated SemVer tag:**
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin vX.Y.Z
   ```

4. **Wait for `vX.Y.Z` tag push CI to pass before publishing the GitHub Release:**
   Again, allow a few seconds if `gh run list` is initially empty:
   ```bash
   gh run list --branch vX.Y.Z --limit 5 --json databaseId,name,status,conclusion,url
   gh run watch <TAG_RUN_ID> --exit-status
   ```
   - If any job fails or is cancelled, **stop immediately** and report the failing run URL — do **not** publish the GitHub Release.

5. **Publish the GitHub Release:**
   ```bash
   gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <path-to-notes.md>
   ```
   - Add `--prerelease` for beta/RC tags (e.g., `v0.2.0-beta.1`).
   - Delete any temporary notes file afterwards (or pipe a single-quoted here-string to `--notes-file -` on PowerShell).
   - Report the published GitHub Release URL and passing CI run URLs to the user.
