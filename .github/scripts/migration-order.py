#!/usr/bin/env python3
"""Fail if a new migration's timestamp is not after the newest one on the base.

Used by the required `checks` job so an out-of-order file is caught before
merge, instead of first failing `supabase db push` after it lands on dev or
main. A new file whose version is older than or equal to the newest migration
already on the base branch (dev or main) is a failure. So is a new file that
reuses a version already on the base, or two new files that share a version.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

VERSION_RE = re.compile(r"^(\d{14})_")
MIGRATIONS_PREFIX = "supabase/migrations/"


def version_from_name(name: str) -> str | None:
    base = Path(name).name
    m = VERSION_RE.match(base)
    return m.group(1) if m else None


def is_migration_path(name: str) -> bool:
    path = name.replace("\\", "/")
    return path.startswith(MIGRATIONS_PREFIX) and path.endswith(".sql")


def check_order(base_paths: list[str], new_paths: list[str]) -> list[str]:
    """Return human-readable errors; empty means the new files are in order."""
    errors: list[str] = []
    base_versions: dict[str, str] = {}
    for path in base_paths:
        if not is_migration_path(path):
            continue
        version = version_from_name(path)
        if version is None:
            errors.append(f"invalid migration filename on the base branch: {Path(path).name}")
            continue
        base_versions[version] = Path(path).name

    new_files: list[tuple[str, str | None]] = []
    for path in new_paths:
        if not is_migration_path(path):
            continue
        new_files.append((Path(path).name, version_from_name(path)))

    if not new_files:
        return errors

    newest = max(base_versions) if base_versions else None
    new_versions: list[str] = []
    for filename, version in new_files:
        if version is None:
            errors.append(
                f"{filename} is not a 14-digit supabase migration name "
                "(expected YYYYMMDDHHMMSS_description.sql)"
            )
            continue
        new_versions.append(version)
        if version in base_versions:
            errors.append(
                f"{filename} reuses version {version}, already used by "
                f"{base_versions[version]} on the base branch"
            )
            continue
        if newest is not None and version <= newest:
            errors.append(
                f"{filename} has version {version}, which is not after the "
                f"newest migration on the base branch ({newest})"
            )

    for version, count in sorted(Counter(new_versions).items()):
        if count > 1:
            errors.append(f"{count} new migration files share version {version}")
    return errors


def _git_lines(repo: Path, args: list[str]) -> list[str]:
    proc = subprocess.run(
        ["git", *args],
        cwd=repo,
        check=True,
        capture_output=True,
        text=True,
    )
    return [line for line in proc.stdout.splitlines() if line]


def list_base_paths(repo: Path, base: str) -> list[str]:
    return _git_lines(repo, ["ls-tree", "-r", "--name-only", base, "--", "supabase/migrations"])


def list_new_paths(repo: Path, base: str, head: str) -> list[str]:
    return _git_lines(
        repo,
        ["diff", "--name-only", "--diff-filter=A", f"{base}...{head}", "--", "supabase/migrations"],
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="Base branch, tag, or SHA")
    parser.add_argument("--head", default="HEAD", help="Head SHA or ref (default: HEAD)")
    parser.add_argument(
        "--repo",
        default=".",
        help="Git repository root (default: current directory)",
    )
    args = parser.parse_args(argv)
    repo = Path(args.repo).resolve()
    try:
        base_paths = list_base_paths(repo, args.base)
        new_paths = list_new_paths(repo, args.base, args.head)
    except subprocess.CalledProcessError as exc:
        err = (exc.stderr or exc.stdout or str(exc)).strip()
        print(f"migration-order: git failed: {err}", file=sys.stderr)
        return 2
    print(f"Base {args.base}: {len(base_paths)} migration file(s)")
    print(f"New on {args.head}: {len(new_paths)} added migration file(s)")
    for path in new_paths:
        print(f"  + {path}")
    errors = check_order(base_paths, new_paths)
    if errors:
        for error in errors:
            print(f"::error::{error}")
            print(error, file=sys.stderr)
        return 1
    print("OK: every new migration is after the newest file on the base branch.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
