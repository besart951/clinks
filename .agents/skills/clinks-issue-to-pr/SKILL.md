---
name: clinks-issue-to-pr
description: The path from a GitHub issue to a merged pull request in CLinks, including which issue comes next, branch name, PR text and what to do when CI fails. Use when starting work, opening or updating a PR, or when asked to continue with the next task.
---

# From issue to merge

The process is defined in [docs/ops/issues.md](../../../docs/ops/issues.md). This is the working order.

## 1. Choose

- The owner's instruction wins. Without one: the open issue in the lowest milestone that has no open blocker under
  «Relationships». An `entscheid` issue comes before everything it blocks, and only the owner closes it.
- Read the whole issue: Ziel, Befund, Umsetzung, Akzeptanzkriterien. If a criterion cannot be checked, ask before
  building.
- No issue for the work: say so and propose one. A small fix next to your change goes in the same PR and is named
  there; anything larger becomes a follow-up issue that the PR links, without stopping the original work.

## 2. Branch

From current `main`, named `<area>/<issue>-<topic>`, for example `ux/356-filterbar`. One issue, one branch, one PR.
Check `git status -sb` first; other agents may be working in the same checkout. Leave their files alone.

## 3. Build

Use the table «Where a change goes» in the root [AGENTS.md](../../../AGENTS.md) to pick the skill. Commit in steps that
each pass their fast check.

## 4. Before the PR

```sh
pnpm format
pnpm verify
```

Plus the suites the change touches (`pnpm test:integration`, the e2e tags of the module). Then run
[clinks-self-review](../clinks-self-review/SKILL.md) on the full diff against `main`.

## 5. PR

Fill in `.github/pull_request_template.md`. It asks for `Closes #<issue>` (`Refs #<issue>` for an intermediate PR),
each acceptance criterion with how it was checked, the checks you ran with their result, «Modern Web Guidance» for UI
work, images for UI work, and decisions you made on your own. Write what is true: a check you did not run is listed
as not run.

## 6. CI and merge

- Red CI: read the failing job's log, reproduce locally with the same command, fix the cause. Do not retry a job to
  get it green, and do not loosen a check, a limit or a test.
- Merge only with green `verify`, `integration`, `e2e` and `e2e-remote`. A push to `main` deploys to debi.
- A UI change waits for the owner to see the images. Everything in «Ask the owner first» waits for the answer.
- Finished work is recorded by the closed issue and its PR; no list in a guide gets a tick.
