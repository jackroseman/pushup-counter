#!/usr/bin/env bash
# Collect "Closes #N" lines for a dev -> main release PR, and optionally write
# them onto that PR's body.
#
# GitHub only auto-closes issues from PRs merged into the default branch (main).
# Feature PRs target the integration branch, so their Closes #N lines do not
# close the issue, and a merge commit does not reliably chain those keywords
# through. The release PR has to list the same issues itself. Open issues mean
# the work is not in production yet.
#
# The list is every issue referenced with Closes/Fixes/Resolves or (on an
# implementation PR) Refs in the included PRs, plus the `issues:` lists in RFC
# files this release implements. Commit subjects like "(#99)" are not treated
# as pull requests unless that number is actually a PR.
#
#   .github/scripts/release-closes.sh              # print the section to stdout
#   .github/scripts/release-closes.sh --apply 12   # insert or refresh the section on PR #12
#   .github/scripts/release-closes.sh --verify 12  # fail if any Closes #N issue is still open
#
# Needs git, gh, and python3. Fetch origin/main and origin/dev first (release.sh
# and the workflow already do). Never merges the PR.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPO="${REPO:-jackroseman/pushup-counter}"
BASE="${BASE:-origin/main}"
HEAD="${HEAD:-origin/dev}"
APPLY_PR=""
VERIFY_PR=""

if [ "${1:-}" = "--apply" ]; then
  APPLY_PR="${2:-}"
  if [ -z "$APPLY_PR" ]; then
    echo "usage: .github/scripts/release-closes.sh --apply <pr-number>" >&2
    exit 2
  fi
elif [ "${1:-}" = "--verify" ]; then
  VERIFY_PR="${2:-}"
  if [ -z "$VERIFY_PR" ]; then
    echo "usage: .github/scripts/release-closes.sh --verify <pr-number>" >&2
    exit 2
  fi
elif [ -n "${1:-}" ]; then
  echo "usage: .github/scripts/release-closes.sh [--apply|--verify <pr-number>]" >&2
  exit 2
fi

collect_section() {
  python3 "$ROOT/.github/scripts/release_closes.py" \
    --repo "$REPO" --base "$BASE" --head "$HEAD"
}

START="<!-- release-closes:start -->"
END="<!-- release-closes:end -->"

apply_section() {
  # stdin: current body; argv: section text (or empty to strip)
  python3 -c '
import re, sys
body = sys.stdin.read()
section = sys.argv[1]
start = "<!-- release-closes:start -->"
end = "<!-- release-closes:end -->"
pat = re.compile(
    r"(?:\n)*## Issues this release closes\n+" + re.escape(start) + r".*?" + re.escape(end) + r"\n*",
    re.S,
)
# Also remove a bare marker block, in case the heading was edited away.
pat_bare = re.compile(r"(?:\n)*" + re.escape(start) + r".*?" + re.escape(end) + r"\n*", re.S)
stripped = pat.sub("\n", body)
if start in stripped:
    stripped = pat_bare.sub("\n", stripped)
stripped = stripped.rstrip() + "\n"
if section.strip():
    out = stripped + "\n" + section.strip() + "\n"
else:
    out = stripped
sys.stdout.write(out)
' "$1"
}

if [ -n "$VERIFY_PR" ]; then
  python3 "$ROOT/.github/scripts/release_closes.py" \
    --repo "$REPO" --verify "$VERIFY_PR"
  exit $?
fi

SECTION="$(collect_section || true)"

if [ -z "$APPLY_PR" ]; then
  if [ -n "$SECTION" ]; then
    printf '%s' "$SECTION"
    if [ "${SECTION: -1}" != $'\n' ]; then
      printf '\n'
    fi
  fi
  exit 0
fi

CURRENT="$(gh pr view "$APPLY_PR" -R "$REPO" --json body --jq '.body // empty')"
UPDATED="$(printf '%s' "$CURRENT" | apply_section "$SECTION")"
if [ "$UPDATED" = "$CURRENT" ] || [ "$UPDATED" = "$CURRENT"$'\n' ]; then
  echo "PR #$APPLY_PR already has the right Closes lines"
  exit 0
fi
TMP="$(mktemp)"
printf '%s' "$UPDATED" >"$TMP"
gh pr edit "$APPLY_PR" -R "$REPO" --body-file "$TMP"
rm -f "$TMP"
echo "updated Closes lines on PR #$APPLY_PR"
