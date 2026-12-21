#!/usr/bin/env python3
"""Lightweight repository security hygiene check (secrets + HACS bundle audit).

Runs both locally in the Pre-Merge Gate and in GitHub Actions CI with zero
external dependencies.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BUNDLE_PATH = (
    REPO_ROOT
    / "custom_components"
    / "flower_management"
    / "frontend"
    / "flower-management-panel.js"
)
MANIFEST_PATH = (
    REPO_ROOT / "custom_components" / "flower_management" / "manifest.json"
)
PYPROJECT_PATH = REPO_ROOT / "pyproject.toml"
PACKAGE_JSON_PATH = REPO_ROOT / "frontend" / "package.json"
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")

# High-confidence secret patterns that must never be committed
SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Google/Gemini API key", re.compile(r"AIza[0-9A-Za-z\-_]{35}")),
    ("OpenAI-style secret key", re.compile(r"\bsk-(?:proj-|live-|test-)?[0-9A-Za-z\-_]{20,}")),
    ("GitHub personal access token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b")),
    ("GitHub fine-grained token", re.compile(r"\bgithub_pat_[0-9A-Za-z_]{22,}\b")),
    ("Private key PEM block", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("Bearer JWT token", re.compile(r"Bearer\s+eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}")),
]

# Paths allowed to contain synthetic dummy keys in unit tests or docs describing patterns
SKIP_PREFIXES = (
    "tests/",
    "scripts/security_check.py",
    "uv.lock",
    "frontend/pnpm-lock.yaml",
)

# Expected external URL prefixes allowed in a built frontend bundle (XML namespaces, React error docs)
ALLOWED_BUNDLE_URL_PREFIXES = (
    "http://www.w3.org/",
    "https://www.w3.org/",
    "https://react.dev/errors/",
    "http://localhost",
    "http://127.0.0.1",
)


def list_repo_files() -> list[Path]:
    """Return all git-tracked and non-ignored untracked files."""
    git_bin = shutil.which("git")
    if git_bin is None:
        raise RuntimeError("git executable not found on PATH")
    proc = subprocess.run(  # noqa: S603
        [git_bin, "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    paths = [REPO_ROOT / line for line in proc.stdout.splitlines() if line.strip()]
    return [p for p in paths if p.is_file()]


def check_secrets() -> list[str]:
    """Scan repo text files for accidental secret leaks."""
    findings: list[str] = []
    for path in list_repo_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        if any(rel == prefix or rel.startswith(prefix) for prefix in SKIP_PREFIXES):
            continue
        try:
            content = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for label, pattern in SECRET_PATTERNS:
            for match in pattern.finditer(content):
                line_no = content.count("\n", 0, match.start()) + 1
                findings.append(f"[SECRET] {label} detected in {rel}:{line_no}")
    return findings


def check_manifest() -> list[str]:
    """Verify manifest.json requirements contain no direct VCS/URL installs."""
    findings: list[str] = []
    if not MANIFEST_PATH.exists():
        return findings
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    for req in manifest.get("requirements", []):
        if "://" in req or req.startswith("git+"):
            findings.append(
                f"[MANIFEST] Direct URL/VCS requirement disallowed in manifest.json: {req}"
            )
    return findings


def check_hacs_bundle() -> list[str]:
    """Audit the committed HACS JS bundle for leaked secrets or unexpected URLs."""
    findings: list[str] = []
    if not BUNDLE_PATH.exists():
        return findings
    content = BUNDLE_PATH.read_text(encoding="utf-8", errors="replace")
    for label, pattern in SECRET_PATTERNS:
        if pattern.search(content):
            findings.append(f"[BUNDLE] {label} detected inside HACS bundle {BUNDLE_PATH.name}")

    url_pattern = re.compile(r"https?://[^\s'\"`<>\\)]+")
    suspicious_urls: set[str] = set()
    for match in url_pattern.finditer(content):
        url = match.group(0)
        if not any(url.startswith(prefix) for prefix in ALLOWED_BUNDLE_URL_PREFIXES):
            suspicious_urls.add(url)
    for url in sorted(suspicious_urls):
        findings.append(
            f"[BUNDLE] Unexpected external URL in HACS bundle (review or allowlist): {url}"
        )
    return findings


def check_version_sync() -> list[str]:
    """Verify manifest.json, pyproject.toml, and frontend/package.json share one SemVer version."""
    findings: list[str] = []
    versions: dict[str, str] = {}

    if MANIFEST_PATH.exists():
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        versions["custom_components/flower_management/manifest.json"] = str(
            manifest.get("version", "")
        )
    if PYPROJECT_PATH.exists():
        pyproject = tomllib.loads(PYPROJECT_PATH.read_text(encoding="utf-8"))
        versions["pyproject.toml"] = str(pyproject.get("project", {}).get("version", ""))
    if PACKAGE_JSON_PATH.exists():
        pkg = json.loads(PACKAGE_JSON_PATH.read_text(encoding="utf-8"))
        versions["frontend/package.json"] = str(pkg.get("version", ""))

    for path_label, ver in versions.items():
        if not SEMVER_RE.match(ver):
            findings.append(f"[VERSION] Invalid or missing SemVer in {path_label}: {ver!r}")

    unique_versions = set(versions.values())
    if len(unique_versions) > 1:
        summary = ", ".join(f"{k}={v}" for k, v in versions.items())
        findings.append(f"[VERSION] Version mismatch across project files: {summary}")

    if (
        len(unique_versions) == 1
        and os.environ.get("GITHUB_REF_TYPE") == "tag"
        and (tag := os.environ.get("GITHUB_REF_NAME", "")).startswith("v")
    ):
        expected = next(iter(unique_versions))
        if tag[1:] != expected:
            findings.append(
                f"[VERSION] Git tag {tag!r} does not match project version {expected!r}"
            )

    return findings


def main() -> int:
    findings: list[str] = []
    findings.extend(check_secrets())
    findings.extend(check_manifest())
    findings.extend(check_version_sync())
    findings.extend(check_hacs_bundle())

    if findings:
        print("Security hygiene check FAILED:", file=sys.stderr)
        for item in findings:
            print(f"  - {item}", file=sys.stderr)
        return 1

    print("Security hygiene check passed (0 secret leaks, synced versions, clean manifest & bundle).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
