#!/usr/bin/env python3
"""Cases for .github/scripts/migration-order.py. No network."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / "migration-order.py"
_SPEC = importlib.util.spec_from_file_location("migration_order", _SCRIPT)
_MOD = importlib.util.module_from_spec(_SPEC)
assert _SPEC.loader is not None
_SPEC.loader.exec_module(_MOD)
check_order = _MOD.check_order


def _base(*versions: str) -> list[str]:
    return [f"supabase/migrations/{v}_existing.sql" for v in versions]


class CheckOrder(unittest.TestCase):
    def test_no_new_files_ok(self):
        self.assertEqual(check_order(_base("20261201033000"), []), [])

    def test_newer_than_base_ok(self):
        self.assertEqual(
            check_order(
                _base("20261201020000", "20261201033000"),
                ["supabase/migrations/20261201053000_rfc0008_best_set_title.sql"],
            ),
            [],
        )

    def test_older_than_newest_fails(self):
        errors = check_order(
            _base("20261201020000"),
            ["supabase/migrations/20261130204500_drop_league_improvement.sql"],
        )
        self.assertEqual(len(errors), 1)
        self.assertIn("20261130204500", errors[0])
        self.assertIn("20261201020000", errors[0])
        self.assertIn("not after the newest", errors[0])

    def test_equal_to_newest_fails(self):
        errors = check_order(
            _base("20261201033000"),
            ["supabase/migrations/20261201033000_duplicate.sql"],
        )
        self.assertTrue(errors)
        self.assertIn("20261201033000", errors[0])

    def test_reuses_older_base_version_fails(self):
        errors = check_order(
            _base("20261129220000", "20261201033000"),
            ["supabase/migrations/20261129220000_reuse.sql"],
        )
        self.assertTrue(any("reuses version" in e or "not after the newest" in e for e in errors))

    def test_two_new_files_same_version_fail(self):
        errors = check_order(
            _base("20261201033000"),
            [
                "supabase/migrations/20261201053000_one.sql",
                "supabase/migrations/20261201053000_two.sql",
            ],
        )
        self.assertTrue(any("share version 20261201053000" in e for e in errors))

    def test_invalid_new_filename_fails(self):
        errors = check_order(
            _base("20261201033000"),
            ["supabase/migrations/oops.sql"],
        )
        self.assertTrue(any("oops.sql" in e for e in errors))

    def test_ignores_non_migration_paths(self):
        self.assertEqual(
            check_order(
                ["README.md", *_base("20261201033000")],
                ["docs/note.md", "supabase/functions/notify/index.ts"],
            ),
            [],
        )

    def test_first_migration_on_empty_base_ok(self):
        self.assertEqual(
            check_order([], ["supabase/migrations/20260101000000_init.sql"]),
            [],
        )


if __name__ == "__main__":
    unittest.main()
