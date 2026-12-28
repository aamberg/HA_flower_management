---
name: demo-video
description: >-
  Generates repeatable Playwright + ffmpeg product demo videos for HA Flower
  Management using the isolated dev/demo/ runner without ever touching the
  frontend bundle. Supports full showcase recordings in any UI language
  (--lang en|de) and GitHub Milestone highlight videos authored via a short
  /grill-me interview. Use when recording a full demo, creating a milestone
  release spotlight video, or updating storyboard chapters.
---

# HA Flower Management — Demo Video Generator Skill

This skill operates the isolated Playwright + `ffmpeg` demo pipeline in `dev/demo/`.

> [!IMPORTANT]
> **Hard Guardrail — Never Touch the Frontend Bundle:**
> Never add Playwright, demo helpers, or demo-only DOM hooks to `frontend/package.json`, `frontend/src/**`, or `custom_components/flower_management/frontend/`. All visual polish (custom cursor, click ripples, chapter captions) is injected at runtime via `dev/demo/src/helpers/overlay.ts` (`page.addInitScript()`).

---

## 1. Preflight Checklist

Before recording, verify the local toolchain:

1. **`ffmpeg` available:** `ffmpeg -version` (on Windows, install once via `winget install Gyan.FFmpeg`).
2. **`dev/demo` dependencies & Chromium installed:**
   ```powershell
   pnpm --dir dev/demo install
   pnpm --dir dev/demo exec playwright install chromium
   ```
   *(Run install/browser download with `BypassSandbox: true` on Windows; Chromium binaries live in `%LOCALAPPDATA%\ms-playwright`, never inside the repo.)*
3. **Typecheck passes:**
   ```powershell
   $env:NPM_CONFIG_USERCONFIG = "NUL"; pnpm --dir dev/demo run typecheck
   ```

---

## 2. Mode A — Full Showcase Video (`--lang en | de`)

Use this mode when the user asks to generate or refresh the complete product showcase video (plus compact README preview WebP/GIF) in a target language.

1. Run the isolated runner (headed mode is the default so Three.js WebGL renders with GPU acceleration; use `BypassSandbox: true` when launching a local Vite server + headed Chromium on Windows):
   ```powershell
   pnpm --dir dev/demo run demo -- --lang en
   # or German:
   pnpm --dir dev/demo run demo -- --lang de
   # or iterate on a single chapter quickly:
   pnpm --dir dev/demo run demo -- --chapter 02-3d-view --lang en
   ```
2. Outputs are written to the gitignored `dev/demo/output/` directory:
   - `ha-flower-management-demo-<lang>.mp4` (1920×1080, H.264, `+faststart`)
   - `readme-preview-<lang>.webp` (~15s 960px animated WebP)
   - `readme-preview-<lang>.gif` (~15s 800px 2-pass palette GIF)
3. **Visual QA (Required):** Inspect the generated `.mp4` directly via `read_file` (video support, e.g., `FPS: 0.5`) to verify:
   - No blank/loading frames at chapter boundaries
   - Smooth 3D WebGL rendering (no context loss or frozen canvas)
   - Captions match the requested language and do not obscure key UI controls
4. **Bundle Cleanliness Check:** Confirm `git diff frontend/ custom_components/` is empty.

---

## 3. Mode B — GitHub Milestone Highlight Video (Interview-Driven)

Use this mode when the user asks to create a spotlight video for a specific GitHub Milestone (e.g., `v0.8.0` or `"Milestone 8"`).

### Step 1 — Gather Milestone Scope
Query the milestone's issues via `gh` (`BypassSandbox: true`):
```powershell
gh issue list --milestone "<MILESTONE_TITLE>" --state all --json number,title,labels,state
```
Summarize the visually demonstrable user-facing features (ignoring pure internal refactors/CI chores unless requested).

### Step 2 — `/grill-me`-Style Interview (One Question at a Time)
Use `ask_question` (one question per turn, recommended option first) to align with the user:
1. **Highlights & Order:** Confirm which 2–4 milestone features to spotlight and their story order.
2. **Language & Target Length:** Confirm language (`en`, `de`, or both) and pacing (~30–60s release spotlight).
3. **Evergreen Promotion:** Ask whether to keep the chapter solely in `dev/demo/src/chapters/milestones/` or **also promote** the new highlights into the evergreen main chapters (`01`–`05`).
4. **Demo Data Readiness:** Check `frontend/src/api/mock/` (read-only) to see if existing `MockApiClient` data already demonstrates the feature, or if the Playwright script should perform live UI interactions to set up the state during the recording.

### Step 3 — Author & Register the Milestone Chapter
1. Create `dev/demo/src/chapters/milestones/<version>-<slug>.ts` implementing `DemoChapter` (using language-independent CSS class/ID selectors and bilingual `title`/`subtitle` captions).
2. Register it in `dev/demo/src/chapters/milestones/index.ts` under key `<version>` (e.g., `"v0.8.0"`).
3. If the user chose evergreen promotion in Step 2, update the relevant chapter(s) in `dev/demo/src/chapters/01-*.ts`..`05-*.ts` as well.
4. Typecheck: `$env:NPM_CONFIG_USERCONFIG = "NUL"; pnpm --dir dev/demo run typecheck`.

### Step 4 — Record, Visually QA & Iterate
1. Record the milestone spotlight:
   ```powershell
   pnpm --dir dev/demo run demo -- --milestone <version> --lang <lang>
   ```
   Output: `dev/demo/output/milestone-<version>-<lang>.mp4`.
2. Inspect the recorded `.mp4` via `read_file` to verify pacing, camera framing, caption clarity, and smooth animations; refine timings if needed and re-record.
3. Confirm `git diff frontend/ custom_components/` is empty before committing the new chapter script on a feature branch.
