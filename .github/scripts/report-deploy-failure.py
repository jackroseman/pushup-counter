#!/usr/bin/env python3
"""Open or comment on a GitHub issue when supabase-deploy fails.

A red run on dev or main must not go unnoticed: the issue is labeled
`deploy-failed` and the body mentions @jackroseman. If an open issue with the
same title already exists, a comment is added instead of opening a duplicate.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

LABEL = "deploy-failed"
MENTION = "@jackroseman"
TITLE_TEMPLATE = "Supabase {env} deploy failed on {branch}"


def issue_title(env: str, branch: str) -> str:
    return TITLE_TEMPLATE.format(env=env, branch=branch)


def issue_body(env: str, branch: str, sha: str, run_url: str, subject: str = "") -> str:
    lines = [
        f"{MENTION} The **{env}** Supabase deploy failed on `{branch}` at `{sha}`.",
        "",
        f"Workflow run: {run_url}",
    ]
    if subject:
        lines.extend(["", f"Commit: {subject}"])
    lines.extend(
        [
            "",
            "This issue is opened automatically so a red `supabase-deploy` run cannot go unnoticed.",
        ]
    )
    return "\n".join(lines) + "\n"


def comment_body(env: str, branch: str, sha: str, run_url: str, subject: str = "") -> str:
    lines = [
        f"{MENTION} The **{env}** Supabase deploy failed again on `{branch}` at `{sha}`.",
        "",
        f"Workflow run: {run_url}",
    ]
    if subject:
        lines.extend(["", f"Commit: {subject}"])
    return "\n".join(lines) + "\n"


def plan(
    open_issues: list[dict],
    env: str,
    branch: str,
    sha: str,
    run_url: str,
    subject: str = "",
) -> dict:
    title = issue_title(env, branch)
    matches = [
        issue
        for issue in open_issues
        if issue.get("state") == "open" and issue.get("title") == title
    ]
    if matches:
        return {
            "action": "comment",
            "number": int(matches[0]["number"]),
            "title": title,
            "body": comment_body(env, branch, sha, run_url, subject),
        }
    return {
        "action": "create",
        "title": title,
        "labels": [LABEL],
        "body": issue_body(env, branch, sha, run_url, subject),
    }


def _gh(args: list[str], input_text: str | None = None) -> str:
    proc = subprocess.run(
        ["gh", *args],
        input=input_text,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise SystemExit((proc.stderr or proc.stdout or "gh failed").strip())
    return proc.stdout


def apply_plan(repo: str, planned: dict) -> None:
    # --force updates the description if the label already exists.
    _gh(
        [
            "label",
            "create",
            LABEL,
            "--repo",
            repo,
            "--color",
            "B60205",
            "--description",
            "A hosted Supabase deploy failed and needs attention",
            "--force",
        ]
    )
    if planned["action"] == "comment":
        _gh(
            [
                "issue",
                "comment",
                str(planned["number"]),
                "--repo",
                repo,
                "--body",
                planned["body"],
            ]
        )
        print(f"Commented on existing {LABEL} issue #{planned['number']}")
        return
    out = _gh(
        [
            "issue",
            "create",
            "--repo",
            repo,
            "--title",
            planned["title"],
            "--label",
            LABEL,
            "--body-file",
            "-",
        ],
        input_text=planned["body"],
    )
    print(out.strip() or f"Opened {LABEL} issue")


def load_open_issues(source: str | None, repo: str, apply: bool) -> list[dict]:
    if source:
        path = Path(source)
        raw = path.read_text() if path.exists() else source
        data = json.loads(raw)
        if not isinstance(data, list):
            raise SystemExit("open issues JSON must be a list")
        return data
    if not apply:
        return []
    raw = _gh(
        [
            "issue",
            "list",
            "--repo",
            repo,
            "--label",
            LABEL,
            "--state",
            "open",
            "--json",
            "number,title,state",
            "--limit",
            "50",
        ]
    )
    return json.loads(raw or "[]")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="owner/name")
    parser.add_argument("--env", required=True, choices=("staging", "production"))
    parser.add_argument("--branch", required=True)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--run-url", required=True)
    parser.add_argument("--subject", default="")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Create or comment with gh. Without this flag, print the plan as JSON.",
    )
    parser.add_argument(
        "--open-issues-json",
        help="Fixture list of open issues (tests / dry plan). Default: gh issue list.",
    )
    args = parser.parse_args(argv)
    open_issues = load_open_issues(args.open_issues_json, args.repo, args.apply)
    planned = plan(open_issues, args.env, args.branch, args.sha, args.run_url, args.subject)
    if not args.apply:
        json.dump(planned, sys.stdout, indent=2)
        sys.stdout.write("\n")
        return 0
    apply_plan(args.repo, planned)
    return 0


if __name__ == "__main__":
    sys.exit(main())
