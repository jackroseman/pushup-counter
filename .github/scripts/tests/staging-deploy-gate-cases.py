#!/usr/bin/env python3
"""Cases for .github/scripts/staging-deploy-gate.py. No network."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / "staging-deploy-gate.py"
_SPEC = importlib.util.spec_from_file_location("staging_deploy_gate", _SCRIPT)
_MOD = importlib.util.module_from_spec(_SPEC)
assert _SPEC.loader is not None
_SPEC.loader.exec_module(_MOD)
evaluate = _MOD.evaluate

HEAD = "ccc111"
OLDER = "bbb222"
UNRELATED = "zzz999"


def ancestor(deploy: str, head: str) -> bool:
    return deploy == OLDER and head == HEAD


def run(**kwargs) -> dict:
    base = {
        "status": "completed",
        "conclusion": "success",
        "headSha": HEAD,
        "url": "https://github.com/example/app/actions/runs/1",
    }
    base.update(kwargs)
    return base


class Evaluate(unittest.TestCase):
    def test_success_on_head(self):
        ok, msg = evaluate(HEAD, [run()], ancestor)
        self.assertTrue(ok)
        self.assertIn("this release head", msg)

    def test_success_on_ancestor_when_later_commits_did_not_deploy(self):
        ok, msg = evaluate(HEAD, [run(headSha=OLDER)], ancestor)
        self.assertTrue(ok)
        self.assertIn(OLDER, msg)
        self.assertIn("ancestor", msg)

    def test_latest_failure_blocks_even_if_older_run_succeeded(self):
        ok, msg = evaluate(
            HEAD,
            [
                run(conclusion="failure", headSha=HEAD, url="https://example/fail"),
                run(conclusion="success", headSha=OLDER, url="https://example/ok"),
            ],
            ancestor,
        )
        self.assertFalse(ok)
        self.assertIn("did not succeed", msg)
        self.assertIn("https://example/fail", msg)

    def test_in_progress_blocks(self):
        ok, msg = evaluate(
            HEAD,
            [run(status="in_progress", conclusion="", headSha=HEAD, url="https://example/wait")],
            ancestor,
        )
        self.assertFalse(ok)
        self.assertIn("in_progress", msg)

    def test_no_runs(self):
        ok, msg = evaluate(HEAD, [], ancestor)
        self.assertFalse(ok)
        self.assertIn("No supabase-deploy runs", msg)

    def test_sha_not_ancestor(self):
        ok, msg = evaluate(HEAD, [run(headSha=UNRELATED)], ancestor)
        self.assertFalse(ok)
        self.assertIn("not an ancestor", msg)
        self.assertIn(UNRELATED, msg)


if __name__ == "__main__":
    unittest.main()
