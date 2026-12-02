#!/usr/bin/env python3
"""Collect issue numbers a release PR should close.

GitHub only auto-closes issues from a PR merged into the default branch.
This module builds that Closes list from the PRs in a release range:

- Closes / Fixes / Resolves in those PR bodies
- Refs in implementation PR bodies (PRs that also Closes something, or
  that say they implement an RFC). Source and feedback issues are often
  only linked with Refs.
- The `issues:` list in RFC front-matter, when the RFC is Implemented
  at HEAD or an included PR implements that RFC.

Commit subjects like "fix the bug (#99)" can name an issue, not a PR.
Callers must drop candidates that are not pull requests before fetching
bodies, and must not fail the release if one number is an issue.
"""

from __future__ import annotations

import re
from typing import Iterable

CLOSE_KW = re.compile(r"(?i)\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b")
REFS_KW = re.compile(r"(?i)\brefs\b")
REF = re.compile(r"(?:https://github.com/[\w.-]+/[\w.-]+/issues/|#)\s*(\d+)")
MERGE_PR = re.compile(r"Merge pull request #(\d+)")
TRAILING_PAREN = re.compile(r"\(#(\d+)\)")
IMPLEMENTS_RFC = re.compile(
    r"(?i)\bimplements\s+(?:\[)?rfc\s*0*(\d+)"
)
FRONT_MATTER = re.compile(r"\A---\n(.*?)\n---", re.S)
RFC_FILE = re.compile(r"^docs/rfcs/(\d{4})-(?!template).+\.md$")


def extract_keyword_issues(text: str, keyword: re.Pattern[str]) -> set[int]:
    nums: set[int] = set()
    body = text or ""
    for match in keyword.finditer(body):
        chunk = body[match.end() :].split("\n", 1)[0]
        if not re.match(r"^\s*(?:https://github.com/[\w.-]+/[\w.-]+/issues/|#)", chunk):
            continue
        nums.update(int(n) for n in REF.findall(chunk))
    return nums


def extract_closes(text: str) -> set[int]:
    return extract_keyword_issues(text, CLOSE_KW)


def extract_refs(text: str) -> set[int]:
    return extract_keyword_issues(text, REFS_KW)


def is_implementation_pr(body: str, title: str = "") -> bool:
    """True if this PR is completing work, not only proposing a design."""
    body = body or ""
    title = title or ""
    # RFC write-up PRs are titled "RFC 0007: ...", not "Implement RFC 0007" or "RFC 0002 phases 1 and 2".
    if re.match(r"(?i)^\s*rfc\s*0*\d+\s*:", title):
        return False
    if re.search(r"(?i)\bimplements\s+(?:\[)?rfc\b", body):
        return True
    return bool(extract_closes(body))


def implemented_rfc_numbers(body: str, title: str = "") -> set[int]:
    nums: set[int] = set()
    if not is_implementation_pr(body, title):
        return nums
    for match in IMPLEMENTS_RFC.finditer(body or ""):
        nums.add(int(match.group(1)))
    return nums


def parse_rfc_front_matter(text: str) -> dict:
    meta: dict = {"rfc": None, "status": None, "issues": []}
    match = FRONT_MATTER.match(text or "")
    if not match:
        return meta
    block = match.group(1)
    rfc = re.search(r"(?m)^rfc:\s*(\d+)\s*$", block)
    if rfc:
        meta["rfc"] = int(rfc.group(1))
    status = re.search(r"(?m)^status:\s*[\"']?([^\"'\n]+?)[\"']?\s*$", block)
    if status:
        meta["status"] = status.group(1).strip()
    issues = re.search(r"(?m)^issues:\s*\[([^\]]*)\]\s*$", block)
    if issues:
        meta["issues"] = [
            int(part)
            for part in re.findall(r"\d+", issues.group(1))
        ]
    return meta


def pr_candidates_from_subjects(subjects: Iterable[str]) -> list[int]:
    """PR numbers to look up. Some trailing (#N) values may be issues."""
    found: list[int] = []
    seen: set[int] = set()
    for subject in subjects:
        for match in MERGE_PR.finditer(subject or ""):
            number = int(match.group(1))
            if number not in seen:
                seen.add(number)
                found.append(number)
        for match in TRAILING_PAREN.finditer(subject or ""):
            number = int(match.group(1))
            if number not in seen:
                seen.add(number)
                found.append(number)
    return found


def rfc_doc_paths(paths: Iterable[str]) -> list[str]:
    out = []
    for path in paths:
        if RFC_FILE.match(path.replace("\\", "/")):
            out.append(path)
    return out


def rfc_became_implemented(head_text: str, base_text: str | None) -> bool:
    head_status = (parse_rfc_front_matter(head_text).get("status") or "").strip().lower()
    if head_status != "implemented":
        return False
    if base_text is None:
        return True
    base_status = (parse_rfc_front_matter(base_text).get("status") or "").strip().lower()
    return base_status != "implemented"


def collect_issue_numbers(
    prs: Iterable[dict],
    rfc_docs: Iterable[tuple[int | None, str, str | None]],
) -> list[int]:
    """Return sorted issue numbers the release PR should close.

    prs is a sequence of {"body": str, "title": str}.
    rfc_docs is (rfc_number_from_filename_or_none, head_text, base_text_or_None).
    An already-implemented RFC that is only typo-edited in this range does not
    add its issues again.
    """
    issues: set[int] = set()
    implemented: set[int] = set()
    for pr in prs:
        body = pr.get("body") or ""
        title = pr.get("title") or ""
        if is_implementation_pr(body, title):
            issues |= extract_closes(body)
            issues |= extract_refs(body)
            implemented |= implemented_rfc_numbers(body, title)
        else:
            # RFC PRs may have a mistaken Closes line; don't use it.
            pass
    for filename_rfc, head_text, base_text in rfc_docs:
        meta = parse_rfc_front_matter(head_text)
        rfc_no = meta["rfc"] if meta["rfc"] is not None else filename_rfc
        if rfc_became_implemented(head_text, base_text) or (
            rfc_no is not None and rfc_no in implemented
        ):
            issues |= set(meta["issues"])
    return sorted(issues)


def section_from_issues(nums: Iterable[int]) -> str:
    numbers = [int(n) for n in nums]
    if not numbers:
        return ""
    lines = [
        "## Issues this release closes",
        "",
        "<!-- release-closes:start -->",
    ]
    for number in numbers:
        lines.append(f"Closes #{number}")
    lines.append("<!-- release-closes:end -->")
    return "\n".join(lines) + "\n"


def _git(args: list[str]) -> str:
    import subprocess

    result = subprocess.run(["git", *args], check=True, capture_output=True, text=True)
    return result.stdout


def _git_show_or_none(spec: str) -> str | None:
    import subprocess

    result = subprocess.run(["git", "show", spec], capture_output=True, text=True)
    if result.returncode != 0:
        return None
    return result.stdout


def _gh_pr(repo: str, number: int) -> dict | None:
    """Return the PR JSON, or None if this number is not a pull request."""
    import json
    import subprocess

    result = subprocess.run(
        ["gh", "api", f"repos/{repo}/pulls/{number}"],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "").lower()
        if "404" in err or "not found" in err:
            return None
        raise RuntimeError(f"gh api pulls/{number} failed: {result.stderr or result.stdout}")
    return json.loads(result.stdout)


def _gh_issue_state(repo: str, number: int) -> dict:
    import json
    import subprocess

    result = subprocess.run(
        [
            "gh",
            "issue",
            "view",
            str(number),
            "--repo",
            repo,
            "--json",
            "number,title,state",
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"gh issue view {number} failed: {result.stderr or result.stdout}"
        )
    return json.loads(result.stdout)


def collect_from_git(repo: str, base: str, head: str, warn=None) -> list[int]:
    import sys

    log = warn or (lambda msg: print(msg, file=sys.stderr))
    subjects = _git(["log", "--format=%s", f"{base}..{head}"]).splitlines()
    prs: list[dict] = []
    for number in pr_candidates_from_subjects(subjects):
        data = _gh_pr(repo, number)
        if data is None:
            log(f"skipping #{number}: not a pull request")
            continue
        prs.append({"body": data.get("body") or "", "title": data.get("title") or ""})
    changed = _git(["diff", "--name-only", base, head, "--", "docs/rfcs/"]).splitlines()
    rfc_docs: list[tuple[int | None, str, str | None]] = []
    for path in rfc_doc_paths(changed):
        match = RFC_FILE.match(path)
        rfc_no = int(match.group(1)) if match else None
        head_text = _git(["show", f"{head}:{path}"])
        base_text = _git_show_or_none(f"{base}:{path}")
        rfc_docs.append((rfc_no, head_text, base_text))
    return collect_issue_numbers(prs, rfc_docs)


def verify_closed(repo: str, numbers: list[int]) -> list[dict]:
    still_open = []
    for number in numbers:
        data = _gh_issue_state(repo, number)
        if (data.get("state") or "").upper() != "CLOSED":
            still_open.append(data)
    return still_open


def main(argv: list[str] | None = None) -> int:
    import argparse
    import sys

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="jackroseman/pushup-counter")
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--head", default="origin/dev")
    parser.add_argument(
        "--verify",
        metavar="PR",
        help="Check that each Closes #N on this PR is actually closed.",
    )
    args = parser.parse_args(argv)

    if args.verify:
        import json
        import subprocess

        raw = subprocess.run(
            [
                "gh",
                "pr",
                "view",
                args.verify,
                "-R",
                args.repo,
                "--json",
                "body",
            ],
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        body = json.loads(raw).get("body") or ""
        numbers = sorted(extract_closes(body))
        if not numbers:
            print("no Closes lines found on the PR", file=sys.stderr)
            return 1
        still_open = verify_closed(args.repo, numbers)
        if not still_open:
            print("all listed issues are closed: " + ", ".join(f"#{n}" for n in numbers))
            return 0
        print("still open after the release:", file=sys.stderr)
        for item in still_open:
            print(f"  #{item['number']} {item.get('title') or ''}", file=sys.stderr)
        return 1

    numbers = collect_from_git(args.repo, args.base, args.head)
    section = section_from_issues(numbers)
    if section:
        sys.stdout.write(section)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
