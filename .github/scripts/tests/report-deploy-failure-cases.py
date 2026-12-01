#!/usr/bin/env python3
"""Cases for .github/scripts/report-deploy-failure.py. No network."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / "report-deploy-failure.py"
_SPEC = importlib.util.spec_from_file_location("report_deploy_failure", _SCRIPT)
_MOD = importlib.util.module_from_spec(_SPEC)
assert _SPEC.loader is not None
_SPEC.loader.exec_module(_MOD)
plan = _MOD.plan
issue_title = _MOD.issue_title
LABEL = _MOD.LABEL
MENTION = _MOD.MENTION


class Plan(unittest.TestCase):
    def test_opens_issue_when_none_match(self):
        planned = plan(
            [{"number": 9, "title": "unrelated", "state": "open"}],
            "staging",
            "dev",
            "abc123",
            "https://github.com/example/app/actions/runs/1",
            "Fix deploy",
        )
        self.assertEqual(planned["action"], "create")
        self.assertEqual(planned["title"], issue_title("staging", "dev"))
        self.assertEqual(planned["labels"], [LABEL])
        self.assertIn(MENTION, planned["body"])
        self.assertIn("staging", planned["body"])
        self.assertIn("abc123", planned["body"])
        self.assertIn("https://github.com/example/app/actions/runs/1", planned["body"])
        self.assertIn("Fix deploy", planned["body"])

    def test_comments_on_existing_open_title(self):
        title = issue_title("staging", "dev")
        planned = plan(
            [{"number": 42, "title": title, "state": "open"}],
            "staging",
            "dev",
            "def456",
            "https://github.com/example/app/actions/runs/2",
        )
        self.assertEqual(planned["action"], "comment")
        self.assertEqual(planned["number"], 42)
        self.assertIn(MENTION, planned["body"])
        self.assertIn("failed again", planned["body"])
        self.assertIn("def456", planned["body"])

    def test_closed_or_other_branch_does_not_dedupe(self):
        planned = plan(
            [
                {"number": 1, "title": issue_title("staging", "dev"), "state": "closed"},
                {"number": 2, "title": issue_title("production", "main"), "state": "open"},
            ],
            "staging",
            "dev",
            "aaa",
            "https://example/run",
        )
        self.assertEqual(planned["action"], "create")
        self.assertIn("staging", planned["title"])


if __name__ == "__main__":
    unittest.main()
