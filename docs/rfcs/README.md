# RFCs

Rep Royale uses a short design doc, reviewed as a pull request, before work that
changes product behavior. The doc is the place to agree on the problem, the
experience, and what the database will decide. Implementation PRs come after the
RFC is accepted.

User feedback is logged first, as a GitHub issue. An RFC is written only when an
issue is worth a design pass.

## Lifecycle

The issue list, filtered by label, should answer where work stands. An open
issue has **exactly one** lifecycle label. Type labels (`feedback`,
`feature-request`, `bug`) stay on for the life of the issue and are not a
status. When the work reaches production, the issue is closed.

```
Issue opened
        ↓
  rfc-needed          (needs a design doc)
  or type labels only (small, well-defined; ready to implement)
        ↓
  rfc:draft           RFC PR opened
        ↓
  rfc:in-review       RFC ready to decide
        ↓
  rfc:accepted        RFC merged as accepted
  or closed           RFC rejected (not planned)
        ↓
  in-progress         Implementation PR opened (Closes #N)
        ↓
  on-dev              That PR merged into dev
        ↓
  closed              Release PR merged into main (prod)
```

A GitHub Action applies `in-progress` and `on-dev` from `Closes` / `Fixes` /
`Resolves` lines on PRs into `dev`. RFC PRs use `Refs`, not `Closes`, so they
do not trigger it. Set `rfc-needed`, `rfc:draft`, `rfc:in-review`, and
`rfc:accepted` when you open or update the RFC (on the issues, and the matching
status label on the RFC PR).

1. **Issue.** Log what you heard or found. Use the Feedback, Feature request, or
   Bug report form, or open the same kind of issue with `gh` (commands below).
   Keep the user's words when you have them.
2. **`rfc-needed`.** Add this label when the issue is worth a design doc. Small
   typo fixes, obvious bug fixes, and chores do not need an RFC.
3. **RFC PR.** Branch from `dev` in a new worktree. Copy
   [0000-template.md](0000-template.md) to `docs/rfcs/NNNN-slug.md`, fill it in,
   and open a PR **into `dev`**. The first section after the title is
   **In plain words**: a short, jargon-free restatement of what changes for a
   user and why. Write it last. The RFC must link the issue or issues that
   prompted it. Do not start implementation in the RFC PR.
4. **Review.** Status moves from Draft to In review when the write-up is ready
   for Jack. Keep the same status in the RFC front-matter and in the PR labels.
   The PR description is the reading copy (see below). Jack can answer the
   numbered questions in one PR comment (for example, "1 library only, 2 no")
   or comment inline on the file.
5. **Decision.** Jack accepts or rejects the RFC. Update the front-matter and
   labels, then merge the RFC PR (including rejected RFCs, so the number and the
   decision stay in the repo). If the RFC is rejected, close its source issues
   as **not planned**, with a comment that names the RFC and the reason.
6. **Implementation.** Later PRs into `dev` do the work. Each one links the RFC
   (`Implements RFC NNNN`). The PR that completes the feature uses `Closes #N`
   for the source issues, and that same PR sets the RFC front-matter to
   Implemented and the PR label to `rfc:implemented`. Opening that PR moves the
   issues to `in-progress`. Do not close the issues by hand when the PR merges
   into `dev`; they move to `on-dev` and stay open until the work reaches
   `main` (production). An open issue means it is not in prod yet.
7. **Release.** The `dev` → `main` release PR must also list `Closes #N` for
   every issue it ships, which should match the issues labeled `on-dev`. That
   list comes from every `Closes` / `Refs` on the included implementation PRs
   and from the `issues:` front-matter of RFC files this release implements,
   so source and feedback issues close even if the implementing PR only used
   `Refs`. GitHub only auto-closes issues from PRs merged into the default
   branch, and it does not reliably chain those keywords through a merge
   commit. After the release merges, verify each listed issue actually closed.
   See [docs/RELEASING.md](../RELEASING.md).

A Saturday review looks at issues labeled `rfc-needed`, open RFC PRs, accepted
RFCs that have not been started, work `in-progress`, and issues `on-dev` that
are waiting for a release. Open issues, including those already on `dev`, are
not in production yet.

## Statuses and labels

RFC pull requests use these labels. Every RFC PR also gets the `rfc` label.
`rfc:draft`, `rfc:in-review`, and `rfc:accepted` are copied onto the source
issues as well, so the issue list shows the same status. `rfc:rejected` and
`rfc:implemented` stay on the RFC PR (`rfc:implemented` after the
implementation PR, not only after the RFC merges).

| Status in front-matter | PR label | Color | Meaning |
| --- | --- | --- | --- |
| Draft | `rfc:draft` | `#D4C5F9` | Write-up in progress |
| In review | `rfc:in-review` | `#F9D0C4` | Ready for Jack to decide |
| Accepted | `rfc:accepted` | `#0E8A16` | Agreed; implementation not started |
| Rejected | `rfc:rejected` | `#B60205` | Will not be built, with the reason in the RFC |
| Implemented | `rfc:implemented` | `#006B75` | The accepted work has been built (on `dev` or later) |

The `rfc` label (`#5319E7`) marks an RFC pull request. Do not use it as an
issue status.

Issue type labels (keep these; they are not a lifecycle status):

| Label | Color | Meaning |
| --- | --- | --- |
| `feedback` | `#FBCA04` | Something a user said, logged as close to verbatim as possible |
| `feature-request` | `#1D76DB` | A proposed change or new capability |
| `bug` | `#d73a4a` | Something wrong or broken |

Issue lifecycle labels (exactly one on an open issue):

| Label | Color | Meaning |
| --- | --- | --- |
| `rfc-needed` | `#FF8C00` | Needs an RFC before implementation |
| `rfc:draft` | `#D4C5F9` | An RFC PR exists; write-up in progress |
| `rfc:in-review` | `#F9D0C4` | The RFC is ready to decide |
| `rfc:accepted` | `#0E8A16` | The RFC is accepted; implementation has not started |
| `in-progress` | `#1F6FEB` | Implementation has started; a PR is open |
| `on-dev` | `#D4A017` | Merged to `dev`; waiting for the production release |

Closed issues are in production. A small, well-defined issue that does not need
an RFC starts with only type labels, which means it is ready to implement.

Apply one lifecycle label at a time and change it when the status changes. The
front-matter is the source of truth for the RFC document once it is merged;
keep the PR and issue labels in step with it.

## Numbering and naming

- Files live at `docs/rfcs/NNNN-kebab-case-slug.md`.
- `0000-template.md` is the template, never a real RFC. The first RFC is `0001`.
- Take the next number when you open the RFC PR: one more than the highest
  `NNNN` already on `origin/dev` or in an open RFC PR. Check both so two drafts
  do not collide.
- Do not reuse or renumber, including after a rejection.

To inspect names on `dev` and in open RFC PRs:

```bash
gh api repos/jackroseman/pushup-counter/contents/docs/rfcs?ref=dev \
  --jq '.[].name'
gh pr list --repo jackroseman/pushup-counter --label rfc --state open \
  --json title,headRefName \
  --jq '.[] | [.title, .headRefName]'
```

Take the max `NNNN` from those filenames, titles, and branch names, then add one.
A filename-only check once you have `origin/dev` fetched:

```bash
git ls-tree -r --name-only origin/dev docs/rfcs/ \
  | grep -E 'docs/rfcs/[0-9]{4}-' \
  | sed -n 's/.*\/\([0-9]\{4\}\)-.*/\1/p' \
  | sort -n \
  | tail -1
```

Also scan open RFC PR branches (`rfc/NNNN-…`) before picking a number. If
nothing is printed, the next RFC is `0001`.

## Who decides

Jack Roseman accepts or rejects RFCs. Anyone can log feedback, open a
feature or bug issue, label an issue `rfc-needed`, and draft an RFC PR. Do not
merge an RFC PR unless Jack has asked you to.

There are no time estimates in an RFC. Do not add a schedule, effort, or "when
this will ship" section.

## Opening a feedback issue

Prefer the Feedback form on GitHub when you are filling it in by hand. From an
agent or the CLI, create the same shape of issue (do not use this as a test;
only file real feedback):

```bash
gh issue create --repo jackroseman/pushup-counter \
  --title "Feedback: <short summary>" \
  --label feedback \
  --body "$(cat <<'MD'
## Who gave it
<name or handle>

## Where / channel
<TestFlight, text, in person, App Store, email, …>

## Verbatim quote
> <their words>

## App version
<version, or unknown>

## Screenshots
<none, or pasted images / links>
MD
)"
```

Add `--label rfc-needed` only when you already know it deserves an RFC. Feature
requests use `--label feature-request` and the Feature request headings
(Problem, Who it is for, Proposed idea, Alternatives). Bugs use `--label bug`
and the Bug report headings (Steps to reproduce, Expected, Actual, Device, iOS,
and app version).

## Listing open RFCs

Use this in the Saturday review. It reports open RFC PRs (still in flight) with
their status label and last-updated time, accepted RFCs that have not shipped,
and issues still waiting for a write-up.

```bash
echo "=== Open RFC PRs ==="
gh pr list --repo jackroseman/pushup-counter --base dev --label rfc --state open \
  --json number,title,updatedAt,labels,url \
  --jq '.[] | {
    number,
    title,
    updatedAt,
    url,
    status: ([.labels[].name | select(startswith("rfc:"))] | join(", "))
  }'

echo "=== Accepted, not yet implemented ==="
gh pr list --repo jackroseman/pushup-counter --label rfc:accepted --state merged \
  --json number,title,updatedAt,url \
  --jq '.[] | {number, title, updatedAt, url, status: "accepted"}'

echo "=== Issues waiting for an RFC ==="
gh issue list --repo jackroseman/pushup-counter --label rfc-needed --state open \
  --json number,title,updatedAt,labels,url \
  --jq '.[] | {number, title, updatedAt, url, labels: [.labels[].name]}'
```

`updatedAt` from GitHub is UTC. Convert it to America/New_York before reporting
it.

Once accepted RFCs live on `dev`, the front-matter is the source of truth (in
case a later commit changed `status` or `updated`). From a checkout of `dev`:

```bash
python3 - <<'PARSE_RFCS'
import pathlib
for path in sorted(pathlib.Path("docs/rfcs").glob("[0-9][0-9][0-9][0-9]-*.md")):
    if path.name == "0000-template.md":
        continue
    text = path.read_text()
    fm = text.split("---", 2)[1]
    fields = {}
    for line in fm.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            fields[k.strip()] = v.strip().strip('"')
    if fields.get("status") in {"Implemented", "Rejected"}:
        continue
    print(
        f"{path}  rfc={fields.get('rfc')}  status={fields.get('status')}  "
        f"updated={fields.get('updated')}  title={fields.get('title')}"
    )
PARSE_RFCS
```

## Opening an RFC PR

Work in a **new worktree** off `origin/dev`. Do not switch or commit in the
shared `/workspace/PushupCounter` checkout.

### PR description (the reading copy)

The markdown file is the source of truth. The PR description is the reading
copy, so the reviewer never has to read raw markdown in the diff.

Write the description in this order, and pass it with `--body-file` when you
open or update the PR:

1. `Refs #N` lines for each source issue (not `Closes`, because merging the
   RFC does not ship the feature).
2. A one-line note that the markdown file is the source of truth and that this
   description mirrors it, plus how to review: answer the numbered questions in
   one PR comment (for example, "1 library only, 2 no"), or comment inline on
   the file.
3. The full RFC body, pasted from the file without the YAML front-matter, so
   it renders in the conversation.
4. A **Questions for you** section that repeats the numbered open questions,
   each with the options and a recommended answer.

Whenever the RFC file changes, re-sync the description from it so they never
disagree. After a question is answered, move the answer into the decision log,
update the file, and re-sync the description.

```bash
git fetch origin dev
NEXT=0001  # or the next number from the commands above
SLUG=short-kebab-slug
git worktree add -b rfc/${NEXT}-${SLUG} /workspace/pc-rfc-${NEXT} origin/dev
cd /workspace/pc-rfc-${NEXT}
cp docs/rfcs/0000-template.md docs/rfcs/${NEXT}-${SLUG}.md
# Fill in the front-matter and sections. Link the issue(s). Do not add a time estimate.
git add docs/rfcs/${NEXT}-${SLUG}.md
git commit -m "docs(rfc): ${NEXT} <title>"
git push -u origin rfc/${NEXT}-${SLUG}
# Build the PR description from the RFC file, then open the PR.
# Fill in the Questions for you section in /tmp/rfc-pr-body.md before creating
# the PR. After later file edits, rebuild the body and run:
#   gh pr edit <n> --repo jackroseman/pushup-counter --body-file /tmp/rfc-pr-body.md
export NEXT SLUG
export RFC_ISSUE=<n>  # source issue number, or a comma-separated list in the header
python3 - <<'PY' > /tmp/rfc-pr-body.md
from pathlib import Path
import os
next_num = os.environ["NEXT"]
slug = os.environ["SLUG"]
issue = os.environ.get("RFC_ISSUE", "<n>")
path = Path(f"docs/rfcs/{next_num}-{slug}.md")
body = path.read_text().split("---", 2)[2].lstrip("\n")
print(f"""Refs #{issue}

`{path}` is the source of truth; this description mirrors it. To review, answer the numbered questions in one PR comment, e.g. "1 library only, 2 no", or comment inline on the file.

{body}
## Questions for you

Repeat each numbered open question here, with its options and a recommended answer.
""")
PY
gh pr create --repo jackroseman/pushup-counter --base dev \
  --title "RFC ${NEXT}: <Title>" \
  --label rfc --label rfc:draft \
  --body-file /tmp/rfc-pr-body.md
```

Do not close the originating issues when the RFC PR merges, and do not close
them by hand when the completing PR merges into `dev`. The completing PR
includes `Closes #N` for each source issue, updates the RFC file to
`status: Implemented`, and switches the label from `rfc:accepted` to
`rfc:implemented`. The issues stay open until the `dev` → `main` release
PR also lists those `Closes #N` lines and is merged.
`.github/workflows/release-pr-closes.yml` copies the lines onto the
release PR when it is opened or edited. If you open that PR by hand, add
the lines yourself, or edit the body to trigger the workflow, or run
`.github/scripts/release-closes.sh --apply <pr>`.

If the RFC is rejected, close the source issues as not planned, with the
reason:

```bash
gh issue close N --repo jackroseman/pushup-counter --reason "not planned" \
  --comment "Closed as not planned. See RFC NNNN (<RFC PR or file url>): <reason>."
```

When the write-up is ready, switch the label from `rfc:draft` to `rfc:in-review`
and mark the PR ready for review. After Jack decides, set the front-matter and
the status label to Accepted or Rejected, then merge only if he has asked you
to.
