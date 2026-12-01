#!/usr/bin/env python3
"""Cases for .github/scripts/issue-lifecycle-labels.py. No network."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / "issue-lifecycle-labels.py"
_SPEC = importlib.util.spec_from_file_location("issue_lifecycle_labels", _SCRIPT)
_MOD = importlib.util.module_from_spec(_SPEC)
assert _SPEC.loader is not None
_SPEC.loader.exec_module(_MOD)
parse_closing_issue_numbers = _MOD.parse_closing_issue_numbers
plan_labels = _MOD.plan_labels
target_for_event = _MOD.target_for_event


class ParseClosingIssueNumbers(unittest.TestCase):
    def test_closes_and_ignores_refs(self):
        body = (
            "Implements RFC 0007.\n\n"
            "Closes #121\n"
            "Refs #82\n"
            "Related: #127\n"
        )
        self.assertEqual(parse_closing_issue_numbers(body), [121])

    def test_several_keywords_and_urls(self):
        body = (
            "Fixes #10, closes #11\n"
            "Resolves https://github.com/example/app/issues/12\n"
        )
        self.assertEqual(parse_closing_issue_numbers(body), [10, 11, 12])

    def test_close_without_number_is_ignored(self):
        body = "Please close this when you can.\nRefs #4\n"
        self.assertEqual(parse_closing_issue_numbers(body), [])

    def test_empty(self):
        self.assertEqual(parse_closing_issue_numbers(""), [])


class TargetForEvent(unittest.TestCase):
    def test_merge_to_dev(self):
        self.assertEqual(target_for_event("closed", True), "on-dev")

    def test_close_without_merge(self):
        self.assertIsNone(target_for_event("closed", False))

    def test_open_or_edit(self):
        self.assertEqual(target_for_event("opened", False), "in-progress")
        self.assertEqual(target_for_event("edited", False), "in-progress")
        self.assertEqual(target_for_event("reopened", False), "in-progress")
        self.assertEqual(target_for_event("ready_for_review", False), "in-progress")


class PlanLabels(unittest.TestCase):
    def test_accepted_to_in_progress(self):
        add, remove = plan_labels(
            ["feature-request", "rfc:accepted", "rfc"], "in-progress"
        )
        self.assertEqual(add, ["in-progress"])
        self.assertEqual(sorted(remove), ["rfc", "rfc:accepted"])

    def test_in_progress_to_on_dev(self):
        add, remove = plan_labels(["bug", "in-progress"], "on-dev")
        self.assertEqual(add, ["on-dev"])
        self.assertEqual(remove, ["in-progress"])

    def test_idempotent(self):
        add, remove = plan_labels(["on-dev", "feedback"], "on-dev")
        self.assertEqual(add, [])
        self.assertEqual(remove, [])

    def test_does_not_downgrade_on_dev(self):
        add, remove = plan_labels(["on-dev"], "in-progress")
        self.assertEqual(add, [])
        self.assertEqual(remove, [])

    def test_unmerged_close_drops_in_progress_only(self):
        add, remove = plan_labels(["feature-request", "in-progress"], None)
        self.assertEqual(add, [])
        self.assertEqual(remove, ["in-progress"])

    def test_type_labels_stay(self):
        add, remove = plan_labels(["feature-request", "rfc-needed"], "in-progress")
        self.assertEqual(add, ["in-progress"])
        self.assertEqual(remove, ["rfc-needed"])
        self.assertNotIn("feature-request", remove)


if __name__ == "__main__":
    unittest.main()
