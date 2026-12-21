---
name: security-audit
description: >-
  Supply-chain security, dependency vetting, 7-day release cooldown enforcement,
  SAST/CVE auditing, and Home Assistant runtime hardening for HA Flower Management.
  Use this skill before adding or upgrading any Python or Node dependency, when
  configuring CI/lockfiles, or during every Pre-Merge security audit.
---

# HA Flower Management — Security & Supply-Chain Audit Skill

Follow this skill whenever installing/upgrading dependencies, touching HTTP/WebSocket/photo/AI handlers, or running the Pre-Merge Gate.

---

## 1. Supply-Chain & Cooldown Policy

1. **Newest Cooldown-Eligible Versions & 7-Day Minimum Release Age:**
   - **Always prefer the newest stable, CVE-free version** that satisfies the 7-day cooldown (no Moderate+ advisories).
   - **Never hand-write package versions from memory** in `frontend/package.json` or `pyproject.toml` (especially stale `^0.x` or outdated major caps that block newer releases). Always add packages via `pnpm add <pkg>` / `uv add <pkg>` without pinning stale versions so the resolver picks the newest release passing the 7-day cooldown automatically.
   - **Python (`uv`)**: Enforced natively via `[tool.uv] exclude-newer = "7 days"` in `pyproject.toml` and recorded in `uv.lock` (with SHA-256 hashes for all wheels/sdists).
   - **Frontend (`pnpm`)**: Enforced natively via `minimumReleaseAge: 10080` (7 days in minutes) in `frontend/pnpm-workspace.yaml` with `pnpm-lock.yaml`.
   - **GitHub Actions**: Every Action MUST be pinned to the newest stable release >= 7 days old using its full 40-character commit SHA, with minimal top-level `permissions: contents: read`.
   - **Dependabot**: Configured with `cooldown: default-days: 7` in `.github/dependabot.yml`.
2. **Blocked Lifecycle Scripts (Node):**
   - `pnpm` v10+ blocks `postinstall` / build scripts by default. Never globally enable lifecycle scripts. Only explicitly allowlist minimal, vetted native build tools (e.g., `esbuild`) if strictly required by Vite/Vitest.
3. **Zero-Day CVE Patch Exceptions:**
   - If a package version < 7 days old fixes a published CVE/GHSA affecting this repo, **ask the user for explicit approval** before waiving the cooldown.
   - Document the CVE ID in the commit message and scope the waiver strictly to that single package (`[tool.uv.exclude-newer-package]` or `pnpm` `minimumReleaseAgeExclude`), then remove the waiver after 7 days.
4. **New Dependency Approval Gate:**
   - Do **not** add any new direct dependency outside the locked-in stack in `AGENTS.md` without:
     1. Running the **Pre-Install Vetting Checklist** below.
     2. Getting **explicit user approval**.
   - Keep `custom_components/flower_management/manifest.json` `requirements` empty (`[]`) — reuse Home Assistant Core's built-in `Pillow`, `aiohttp`, and `voluptuous` (Hassfest forbids listing HA Core dependencies in custom integration manifests).

---

## 2. Pre-Install Dependency Vetting Checklist

Before proposing or installing any new direct package (Python or Node):
1. **Verify exact package name** (guard against typosquatting / slopsquatting).
2. **Check release age >= 7 days** and active maintenance (official source repository URL, recent release history, reputable maintainers).
3. **Check known advisories** (PyPI/OSV/GHSA) and license compatibility (MIT/Apache-2.0/BSD/ISC).
4. **Inspect transitive footprint** (avoid tiny utility packages that pull dozens of transitive packages or bloat the HACS JS bundle).
5. **Install via cooldown-enforcing tooling only (never hand-write stale versions)**:
   - Python: `uv add <pkg>` (without pinning an old version; never raw `pip install` into the project).
   - Frontend: `pnpm add <pkg>` / `pnpm add -D <pkg>` (without pinning an old version; never hand-write `package.json` version ranges from memory and never run `npm install` with lifecycle scripts enabled).
   - After scaffolding or upgrading, verify no newer cooldown-eligible versions were accidentally capped (`cd frontend && pnpm outdated` / `uv pip list --outdated`).

---

## 3. Local Security Audit Gate (Run Before Every Merge)

Run the applicable checks from the repo root:

### A. Python (when `pyproject.toml`, `uv.lock`, `custom_components/`, or `tests/` changed)
```bash
# 1. Static security analysis (ruff with flake8-bandit S-rules)
uv run ruff check custom_components tests

# 2. Dependency CVE audit (fails on known vulnerabilities; block Moderate+)
uv run pip-audit --strict --desc

# 3. Secret & manifest/bundle hygiene check
python3 scripts/security_check.py
```

### B. Frontend (when `frontend/` or `custom_components/flower_management/frontend/` changed)
```bash
# 1. Dependency CVE audit (blocks on Moderate+ severity, warns on Low)
cd frontend && pnpm audit --audit-level=moderate

# 2. Verify fresh HACS bundle matches committed artifact & run secret/URL hygiene check
cd frontend && pnpm run build
cd .. && python3 scripts/security_check.py
```

### C. Severity & Failure Policy
- **Moderate, High, or Critical CVE** → **BLOCK** merge/CI until patched (or explicitly mitigated/accepted by the user).
- **Low CVE** → **WARN** in PR/summary and track for next dependency refresh.
- **Any secret match or ruff `S` security error** → **BLOCK** until resolved.

---

## 4. Home Assistant Runtime Security Checklist

Verify these controls whenever implementing or reviewing backend/frontend features:

1. **Photo Uploads (`photo_store.py`, `http_api.py`):**
   - `requires_auth = True` on all HTTP views.
   - Enforce `15 MB` upload cap BEFORE reading full body into memory.
   - Set Pillow `Image.MAX_IMAGE_PIXELS` (e.g., `25_000_000`) to prevent decompression bombs.
   - Validate real image format via Pillow (never trust client `Content-Type` or filename extension); re-encode strictly to WebP and strip all EXIF/GPS metadata.
   - Store under generated UUID filenames only and verify `photo_id` exists in `Store` before filesystem access (zero path traversal).
2. **WebSocket API (`websocket_api.py`):**
   - Validate every payload with strict `voluptuous` schemas: finite numbers (reject `NaN`/`Inf`), sane coordinate/dimension bounds, string length limits, and collection size caps.
   - Never return `CONF_AI_API_KEY` or raw internal exception tracebacks to WS clients.
3. **AskAI & Options Flow (`ai_service.py`, `config_flow.py`):**
   - Store `ai_api_key` strictly in `entry.options`; never write it to `.storage/flower_management`, never log it, and redact it in all error messages.
   - Allow `https://` for any `ai_base_url` and `http://` for local/LAN endpoints (e.g., local Ollama), but enforce strict HTTP timeouts, cap response body size, and **never forward `Authorization` headers across HTTP redirects** (`allow_redirects=False` or strip auth headers).
   - Treat user plant/room names and photo contents as untrusted input in AI prompts; strictly validate and clamp structured AI JSON fields (e.g., `suggested_watering_interval_days` within `1..365`, string length limits).
4. **Frontend & Shadow DOM (`frontend/`):**
   - Never render AI outputs, room names, or flower names via `dangerouslySetInnerHTML` or raw HTML injection.
   - Never embed API keys, tokens, or external telemetry/CDN calls in the built HACS bundle.
