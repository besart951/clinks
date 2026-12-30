# Skills in this repository

`modern-web-guidance` is vendored and locked in `skills-lock.json`; never edit it here, update it with
`pnpx modern-web-guidance@latest update`. Everything named `clinks-*` is written and maintained in this repository.

## When something becomes a skill

Add a `clinks-*` skill only when all three hold:

1. It is a procedure with several steps in more than one folder, and an agent has skipped a step at least once.
2. It depends on this repository's files, commands or contracts. General knowledge an agent already has is not a
   skill.
3. It has its own trigger and its own «Done when». A single rule belongs in the nearest `AGENTS.md`; a rule a script
   can test belongs in `scripts/ci`.

Prefer extending an existing skill to adding a new one. Two skills that could both match the same task are a defect:
merge them or sharpen the descriptions.

## Shape

- Folder name and `name` in the frontmatter are the same, lower case with hyphens.
- `description` says what the skill does and when to use it, in the third person, with the words a task would
  contain. Agents choose a skill from this line alone.
- The body is the order of work: numbered steps, real paths, commands that can be pasted, and «Done when». Say what
  to do; pair every «never» with the alternative.
- Stay under 8 KB. Detail that only some tasks need goes in a file next to `SKILL.md` and is linked from it.
- Link the skill from the table «Where a change goes» in the root [AGENTS.md](../../AGENTS.md). A skill nothing
  links to fails `node scripts/ci/check-agent-docs.mjs`.

## Changing a skill

Change it in the PR that changed the procedure. When an agent got something wrong, first ask whether a check could
catch it; only then add a sentence here.
