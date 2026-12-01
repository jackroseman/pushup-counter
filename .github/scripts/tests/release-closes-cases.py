#!/usr/bin/env python3
"""Cases for .github/scripts/release_closes.py. No network."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / "release_closes.py"
_SPEC = importlib.util.spec_from_file_location("release_closes", _SCRIPT)
_MOD = importlib.util.module_from_spec(_SPEC)
assert _SPEC.loader is not None
_SPEC.loader.exec_module(_MOD)

pr_candidates_from_subjects = _MOD.pr_candidates_from_subjects
extract_closes = _MOD.extract_closes
extract_refs = _MOD.extract_refs
is_implementation_pr = _MOD.is_implementation_pr
parse_rfc_front_matter = _MOD.parse_rfc_front_matter
collect_issue_numbers = _MOD.collect_issue_numbers
rfc_doc_paths = _MOD.rfc_doc_paths
section_from_issues = _MOD.section_from_issues

RFC_0002 = """---
rfc: 2
title: "Improve push-up counting reliability"
status: Draft
issues: [82, 99]
---

# RFC 0002
"""

RFC_0002_IMPLEMENTED = RFC_0002.replace("status: Draft", "status: Implemented")

PR_97 = """Implements [RFC 0002](https://example.com) phases 1 and 2.

Closes #99
Refs #82

## Phase 1: scoring fix (#82)
"""

PR_89_RFC = """Refs #82

`docs/rfcs/0002-fast-pace-face-tracking.md` is the source of truth.
"""

PR_126 = """Implements RFC 0007 (PR #122).

Closes #121
"""


class Candidates(unittest.TestCase):
    def test_merge_commits_and_trailing_issue_number(self):
        subjects = [
            "Merge pull request #97 from jackroseman/feat/0002-scoring-fix",
            "feat(counting): RFC 0002 phase 2, remove proximity (#99)",
            "docs(rfc): 0002 add phase 2 (#99)",
            "Merge pull request #89 from jackroseman/rfc/0002-fast-pace-face-tracking",
        ]
        self.assertEqual(pr_candidates_from_subjects(subjects), [97, 99, 89])


class Extract(unittest.TestCase):
    def test_closes_and_refs_are_distinct(self):
        self.assertEqual(extract_closes(PR_97), {99})
        self.assertEqual(extract_refs(PR_97), {82})

    def test_rfc_pr_has_refs_only(self):
        self.assertEqual(extract_closes(PR_89_RFC), set())
        self.assertEqual(extract_refs(PR_89_RFC), {82})
        self.assertFalse(is_implementation_pr(PR_89_RFC, "RFC 0002: Count fast reps"))
        self.assertTrue(is_implementation_pr(PR_97, "RFC 0002 phases 1 and 2: scoring fix"))
        # An RFC PR that mistakenly uses Closes is still not an implementation PR.
        self.assertFalse(
            is_implementation_pr("Refs #121\n\nCloses #121\n", "RFC 0007: End a set after idle time")
        )


class FrontMatter(unittest.TestCase):
    def test_issues_and_status(self):
        meta = parse_rfc_front_matter(RFC_0002)
        self.assertEqual(meta["rfc"], 2)
        self.assertEqual(meta["status"], "Draft")
        self.assertEqual(meta["issues"], [82, 99])


class Collect(unittest.TestCase):
    def test_implementing_pr_carries_refs_and_closes(self):
        # The #82 failure: Closes #99 only, Refs #82 on the implementing PR.
        prs = [{"body": PR_97, "title": "RFC 0002 phases 1 and 2: scoring fix"}]
        self.assertEqual(collect_issue_numbers(prs, []), [82, 99])

    def test_rfc_only_pr_does_not_close_source_issues(self):
        # A release that only merged the RFC doc must not close #82.
        prs = [{"body": PR_89_RFC, "title": "RFC 0002: Count fast reps"}]
        self.assertEqual(collect_issue_numbers(prs, [(2, RFC_0002, None)]), [])

    def test_implemented_rfc_front_matter_is_a_backstop(self):
        prs = [{"body": PR_126, "title": "Implement RFC 0007: end a set after idle time"}]
        rfc7 = """---
rfc: 7
status: Implemented
issues: [121]
---
"""
        self.assertEqual(collect_issue_numbers(prs, [(7, rfc7, None)]), [121])

    def test_implements_rfc_uses_front_matter_even_if_status_is_draft(self):
        # RFC 0002 shipped while its front-matter still said Draft.
        prs = [{"body": PR_97, "title": "RFC 0002 phases 1 and 2: scoring fix"}]
        self.assertEqual(collect_issue_numbers(prs, [(2, RFC_0002, None)]), [82, 99])

    def test_draft_rfc_file_alone_is_ignored(self):
        self.assertEqual(collect_issue_numbers([], [(2, RFC_0002, None)]), [])

    def test_already_implemented_rfc_edit_does_not_reclose(self):
        already = """---
rfc: 6
status: Implemented
issues: [98]
---
"""
        typo = already.replace("Implemented", "Implemented")
        # Unslop / typo on an RFC that already shipped must not list #98 again.
        self.assertEqual(
            collect_issue_numbers(
                [{"body": "chore: unslop docs", "title": "chore: unslop"}],
                [(6, typo, already)],
            ),
            [],
        )

    def test_rfc_pr_with_closes_and_other_rfc_mention_does_not_pull_old_issues(self):
        body = (
            "Refs #121\n\nCloses #121\n\n"
            "Related: RFC 0002 counting reliability (#82).\n"
        )
        prs = [{"body": body, "title": "RFC 0007: End a set after a configurable idle time"}]
        self.assertEqual(
            collect_issue_numbers(prs, [(2, RFC_0002, RFC_0002)]),
            [],
        )

    def test_section_format(self):
        text = section_from_issues([82, 99])
        self.assertIn("Closes #82", text)
        self.assertIn("Closes #99", text)
        self.assertIn("<!-- release-closes:start -->", text)

    def test_rfc_doc_path_filter(self):
        self.assertEqual(
            rfc_doc_paths(
                [
                    "docs/rfcs/0002-fast-pace-face-tracking.md",
                    "docs/rfcs/0000-template.md",
                    "docs/rfcs/README.md",
                    "docs/rfcs/0002-appendix-a-trace-evidence.md",
                    "docs/RELEASING.md",
                ]
            ),
            [
                "docs/rfcs/0002-fast-pace-face-tracking.md",
                "docs/rfcs/0002-appendix-a-trace-evidence.md",
            ],
        )


if __name__ == "__main__":
    unittest.main()
