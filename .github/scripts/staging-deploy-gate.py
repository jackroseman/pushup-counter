#!/usr/bin/env python3
"""Release-PR gate: the latest staging deploy for dev must have succeeded.

The release PR (dev → main) should not merge unless the most recent
`supabase-deploy` run on `dev` succeeded, and that run's SHA is this
release head or an ancestor of it. A later failed deploy (the #131 case)
fails the gate until a successful staging deploy exists again.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Callable


def evaluate(
    head_sha: str,
    runs: list[dict],
    is_ancestor: Callable[[str, str], bool],
) -> tuple[bool, str]:
    """Return (ok, message). `runs` must be newest-first."""
    if not head_sha:
        return False, "Release PR head SHA is missing."
    if not runs:
        return False, "No supabase-deploy runs found on branch dev."

    latest = runs[0]
    status = (latest.get("status") or "").lower()
    conclusion = (latest.get("conclusion") or "").lower()
    deploy_sha = latest.get("headSha") or latest.get("head_sha") or ""
    url = latest.get("url") or latest.get("html_url") or "(no run url)"

    if status and status != "completed":
        return (
            False,
            f"The latest staging deploy on dev is still {status}: {url}. "
            "Wait for it to finish, then re-run this gate.",
        )
    if conclusion != "success":
        return (
            False,
            f"The latest staging deploy on dev did not succeed "
            f"(conclusion={conclusion or 'unknown'}): {url}. "
            "A red supabase-deploy run must be fixed before this release PR merges.",
        )
    if not deploy_sha:
        return False, f"The latest staging deploy has no head SHA: {url}."
    if deploy_sha != head_sha and not is_ancestor(deploy_sha, head_sha):
        return (
            False,
            f"The latest successful staging deploy is {deploy_sha}, which is not "
            f"an ancestor of this release head {head_sha}: {url}.",
        )
    if deploy_sha == head_sha:
        detail = "it is this release head"
    else:
        detail = f"its SHA {deploy_sha} is an ancestor of this release head"
    return True, f"Latest staging deploy on dev succeeded ({detail}): {url}."


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head-sha", required=True, help="Release PR head SHA")
    parser.add_argument(
        "--runs-json",
        required=True,
        help="Path to, or inline, a newest-first JSON list of workflow runs",
    )
    parser.add_argument(
        "--ancestor-shas",
        default="",
        help="Comma-separated SHAs that are ancestors of --head-sha (tests / precomputed).",
    )
    args = parser.parse_args(argv)

    from pathlib import Path

    source = Path(args.runs_json)
    raw = source.read_text() if source.exists() else args.runs_json
    runs = json.loads(raw)
    if not isinstance(runs, list):
        print("runs JSON must be a list", file=sys.stderr)
        return 2

    ancestors = {sha.strip() for sha in args.ancestor_shas.split(",") if sha.strip()}

    def is_ancestor(deploy_sha: str, head_sha: str) -> bool:
        return deploy_sha in ancestors or deploy_sha == head_sha

    ok, message = evaluate(args.head_sha, runs, is_ancestor)
    if ok:
        print(message)
        return 0
    print(f"::error::{message}")
    print(message, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
