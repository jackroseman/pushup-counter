#!/usr/bin/env python3
"""Issue lifecycle labels for PRs into the integration branch.

When a PR whose body uses Closes/Fixes/Resolves #N is opened into the
integration branch, those issues move to `in-progress`. When that PR merges,
they move to `on-dev`. RFC PRs use Refs, not Closes, so they do not trigger
this. Issues close later, when the release PR merges to the default branch.

An open issue should have exactly one lifecycle label:

  rfc-needed, rfc:draft, rfc:in-review, rfc:accepted, in-progress, on-dev

The `rfc` label belongs on RFC PRs, not on issues. This script removes it from
an issue when it applies a lifecycle label.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys

LIFECYCLE = [
    "rfc-needed",
    "rfc:draft",
    "rfc:in-review",
    "rfc:accepted",
    "in-progress",
    "on-dev",
]

# Leftover from when issues were also tagged `rfc`.
ISSUE_EXTRA_REMOVE = ["rfc"]

CLOSE_KW = re.compile(r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b")
REF = re.compile(r"(?:https://github.com/[\w.-]+/[\w.-]+/issues/|#)\s*(\d+)")

# Do not move an issue backward: on-dev stays on-dev if a later PR is opened.
RANK = {name: i for i, name in enumerate(LIFECYCLE)}


def parse_closing_issue_numbers(text: str) -> list[int]:
    nums: set[int] = set()
    body = text or ""
    for match in CLOSE_KW.finditer(body):
        chunk = body[match.end() :].split("\n", 1)[0]
        if not re.match(r"^\s*(?:https://github.com/[\w.-]+/[\w.-]+/issues/|#)", chunk):
            continue
        nums.update(int(n) for n in REF.findall(chunk))
    return sorted(nums)


def current_lifecycle(labels: list[str]) -> str | None:
    present = [name for name in LIFECYCLE if name in labels]
    if not present:
        return None
    return max(present, key=lambda name: RANK[name])


def target_for_event(event: str, merged: bool) -> str | None:
    """Return the lifecycle label to apply, or None to only drop in-progress."""
    if event == "closed" and merged:
        return "on-dev"
    if event == "closed" and not merged:
        return None
    return "in-progress"


def plan_labels(
    current: list[str], target: str | None
) -> tuple[list[str], list[str]]:
    """Return (add, remove). Never downgrades past an existing higher label.

    Closing an unmerged PR (target is None) only removes `in-progress`.
    """
    current_set = set(current)
    existing = current_lifecycle(current)

    if target is None:
        remove = ["in-progress"] if "in-progress" in current_set else []
        return [], remove

    if existing is not None and RANK[existing] > RANK[target]:
        return [], []

    add = [] if target in current_set else [target]
    remove = [
        name
        for name in LIFECYCLE + ISSUE_EXTRA_REMOVE
        if name != target and name in current_set
    ]
    return add, remove


def _run_gh(args: list[str]) -> str:
    result = subprocess.run(
        ["gh", *args], check=True, capture_output=True, text=True
    )
    return result.stdout


def apply_plan(repo: str, issue: int, add: list[str], remove: list[str]) -> None:
    if not add and not remove:
        print(f"#{issue}: no label change", file=sys.stderr)
        return
    args = ["issue", "edit", str(issue), "--repo", repo]
    for name in add:
        args.extend(["--add-label", name])
    for name in remove:
        args.extend(["--remove-label", name])
    _run_gh(args)
    print(f"#{issue}: add {add or '[]'}; remove {remove or '[]'}", file=sys.stderr)


def issue_state(repo: str, issue: int) -> tuple[bool, list[str]]:
    raw = _run_gh(
        [
            "issue",
            "view",
            str(issue),
            "--repo",
            repo,
            "--json",
            "state,labels",
        ]
    )
    data = json.loads(raw)
    labels = [label["name"] for label in data.get("labels", [])]
    return data["state"].upper() == "OPEN", labels


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--event",
        required=True,
        choices=("opened", "edited", "reopened", "ready_for_review", "closed"),
    )
    parser.add_argument("--merged", choices=("true", "false"), default="false")
    parser.add_argument("--body-file", help="PR body; stdin if omitted")
    parser.add_argument("--repo", default="", help="owner/repo; required with --apply")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Edit issues with gh. Otherwise print the plan as JSON.",
    )
    args = parser.parse_args(argv)

    if args.body_file:
        with open(args.body_file, encoding="utf-8") as handle:
            body = handle.read()
    else:
        body = sys.stdin.read()

    merged = args.merged == "true"
    target = target_for_event(args.event, merged)
    issues = parse_closing_issue_numbers(body)
    plan = []
    if not issues:
        if not args.apply:
            json.dump(plan, sys.stdout)
            sys.stdout.write("\n")
        return 0

    if args.apply and not args.repo:
        print("--apply requires --repo", file=sys.stderr)
        return 2

    for number in issues:
        if args.apply:
            open_, labels = issue_state(args.repo, number)
            if not open_:
                print(f"#{number}: skipped, already closed", file=sys.stderr)
                continue
            add, remove = plan_labels(labels, target)
            apply_plan(args.repo, number, add, remove)
        else:
            plan.append({"issue": number, "target": target})
    if not args.apply:
        json.dump(plan, sys.stdout)
        sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
