#!/usr/bin/env python3
"""
Deterministic UTF-8 portable ZIP packager for PLUGMIND.
Produces:
  - <out>/PlugMind-<tag>-win64.zip     (versioned archive)
  - <out>/PlugMind-win64-portable.zip  (stable latest-download asset)
  - <out>/SHA256SUMS.txt               (checksums for both)
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import sys
import zipfile
from pathlib import Path

ROOT_FILES = [
    "启动AI.bat",
    "一键测速自检.bat",
    "使用说明.md",
    "README.md",
    "README.en.md",
    "AGENT_ADAPT_GUIDE.md",
    "LICENSE",
]

SCRIPT_FILES = [
    "scripts/launch.ps1",
    "scripts/benchmark.ps1",
    "scripts/install-engine.ps1",
    "scripts/sd-bridge.ps1",
]

INCLUDE_DIRS = [
    "webui",
    "bin/cpu",
    "bin/vulkan",
    "bin/sd",
]

SKIP_EXTENSIONS = {".gguf", ".safetensors", ".sft", ".pyc"}
SKIP_DIR_NAMES = {"__pycache__", ".git", ".github"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_entries(repo_root: Path) -> list[tuple[Path, str]]:
    entries: list[tuple[Path, str]] = []

    for rel in ROOT_FILES + SCRIPT_FILES:
        src = repo_root / rel
        if not src.is_file():
            raise FileNotFoundError(f"Required file missing: {src}")
        entries.append((src, rel))

    models_gitkeep = repo_root / "models" / ".gitkeep"
    if models_gitkeep.is_file():
        entries.append((models_gitkeep, "models/.gitkeep"))

    image_models_gitkeep = repo_root / "image_models" / ".gitkeep"
    if image_models_gitkeep.is_file():
        entries.append((image_models_gitkeep, "image_models/.gitkeep"))

    for rel_dir in INCLUDE_DIRS:
        base = repo_root / rel_dir
        if not base.is_dir():
            raise FileNotFoundError(f"Required directory missing: {base}")
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIR_NAMES)
            for fname in sorted(filenames):
                src = Path(dirpath) / fname
                if src.suffix.lower() in SKIP_EXTENSIONS:
                    continue
                arcname = src.relative_to(repo_root).as_posix()
                entries.append((src, arcname))

    # Sanity checks: ensure CPU/Vulkan llama-server and stable-diffusion.cpp binaries are bundled
    arcnames = {a for _, a in entries}
    for required_bin in ("bin/cpu/llama-server.exe", "bin/vulkan/llama-server.exe", "bin/sd/sd-cli.exe"):
        if required_bin not in arcnames:
            raise RuntimeError(
                f"Engine binary missing ({required_bin}). Run scripts/install-engine.ps1 first."
            )

    entries.sort(key=lambda item: item[1])
    return entries


def build_zip(entries: list[tuple[Path, str]], dest_zip: Path, prefix_dir: str) -> None:
    dest_zip.parent.mkdir(parents=True, exist_ok=True)
    if dest_zip.exists():
        dest_zip.unlink()

    with zipfile.ZipFile(dest_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for src, arcname in entries:
            full_arc = f"{prefix_dir}/{arcname}" if prefix_dir else arcname
            zf.write(src, arcname=full_arc)


def main() -> int:
    parser = argparse.ArgumentParser(description="Package PLUGMIND portable Windows x64 ZIP")
    parser.add_argument("--tag", required=True, help="Release tag, e.g. v1.0.2")
    parser.add_argument("--repo", default=".", help="Repository root path")
    parser.add_argument("--out", default="dist", help="Output directory")
    parser.add_argument(
        "--prefix",
        default="PlugMind",
        help="Top-level directory inside the ZIP (empty string for flat root)",
    )
    args = parser.parse_args()

    tag = args.tag.strip()
    if not tag:
        raise ValueError("--tag must not be empty")

    repo_root = Path(args.repo).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    entries = collect_entries(repo_root)
    versioned_zip = out_dir / f"PlugMind-{tag}-win64.zip"
    stable_zip = out_dir / "PlugMind-win64-portable.zip"

    print(f"Packaging {len(entries)} files -> {versioned_zip.name}")
    build_zip(entries, versioned_zip, args.prefix)
    shutil.copy2(versioned_zip, stable_zip)

    versioned_hash = sha256_file(versioned_zip)
    stable_hash = sha256_file(stable_zip)
    assert versioned_hash == stable_hash

    sums_path = out_dir / "SHA256SUMS.txt"
    sums_path.write_text(
        f"{stable_hash}  {stable_zip.name}\n{versioned_hash}  {versioned_zip.name}\n",
        encoding="utf-8",
    )

    size_mb = versioned_zip.stat().st_size / (1024 * 1024)
    print(f"Done: {versioned_zip.name} & {stable_zip.name} ({size_mb:.2f} MB)")
    print(f"SHA-256: {versioned_hash}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
