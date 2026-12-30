import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { budgets, checkAgentDocs, frontmatter, linkTargets, pnpmCommands } from './check-agent-docs.mjs';

const skill = '.agents/skills/clinks-demo/SKILL.md';
const skillText = '---\nname: clinks-demo\ndescription: Does a thing. Use when the thing is needed.\n---\n\n# Demo\n';

function repository(files) {
	const root = mkdtempSync(join(tmpdir(), 'agent-docs-'));
	const all = { 'package.json': JSON.stringify({ scripts: { verify: 'x' } }), ...files };
	for (const [path, text] of Object.entries(all)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	return root;
}

function problemsOf(files, packages = new Map()) {
	const root = repository(files);
	try {
		const checked = Object.keys(files).filter((path) => /(?:AGENTS|SKILL)\.md$/.test(path));
		return checkAgentDocs(root, checked, packages);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('accepts linked guides and skills with existing commands', () => {
	const problems = problemsOf(
		{
			'AGENTS.md': `Run \`pnpm verify\` and \`pnpm --filter @clinks/api openapi\`.\n[api](apps/api/AGENTS.md) [demo](${skill})\n`,
			'apps/api/AGENTS.md':
				'# api\n\n```sh\npnpm --filter @clinks/api exec vitest run\npnpm --filter @clinks/<package> check\n```\n',
			[skill]: skillText,
		},
		new Map([['@clinks/api', new Set(['openapi'])]]),
	);
	assert.deepEqual(problems, []);
});

test('reports a dead link, also as a reference definition', () => {
	const problems = problemsOf({ 'AGENTS.md': '[gone](docs/gone.md) and [later][ref]\n\n[ref]: docs/later.md\n' });
	assert.equal(problems.length, 2);
	assert.match(problems[0], /docs\/gone\.md does not exist/);
	assert.match(problems[1], /docs\/later\.md does not exist/);
});

test('reports commands that no longer exist', () => {
	const problems = problemsOf(
		{ 'AGENTS.md': '`pnpm lint:fast`, `pnpm --filter @clinks/api keys`, `pnpm --filter @clinks/gone check`\n' },
		new Map([['@clinks/api', new Set(['openapi'])]]),
	);
	assert.deepEqual(problems, [
		'AGENTS.md: `pnpm lint:fast` is not a script of the root package.',
		'AGENTS.md: @clinks/api has no script `keys`.',
		'AGENTS.md: no workspace package @clinks/gone.',
	]);
});

test('reports a guide or skill nothing links to', () => {
	const problems = problemsOf({ 'AGENTS.md': '# root\n', 'apps/api/AGENTS.md': '# api\n', [skill]: skillText });
	assert.equal(problems.length, 2);
	assert.match(problems[0], /^apps\/api\/AGENTS\.md: nothing links to it/);
	assert.match(problems[1], /clinks-demo\/SKILL\.md: nothing links to it/);
});

test('counts a link from a nested guide', () => {
	const problems = problemsOf({
		'AGENTS.md': '[web](apps/web/AGENTS.md)\n',
		'apps/web/AGENTS.md': `[demo](../../${skill})\n`,
		[skill]: skillText,
	});
	assert.deepEqual(problems, []);
});

test('holds the size budgets', () => {
	const problems = problemsOf({
		'AGENTS.md': `[demo](${skill})\n` + 'x'.repeat(budgets.root),
		[skill]: skillText + 'x'.repeat(budgets.skill),
	});
	assert.equal(problems.length, 2);
	assert.match(problems[0], /^AGENTS\.md: \d+ bytes, budget 16000/);
	assert.match(problems[1], /SKILL\.md: \d+ bytes, budget 8000/);
});

test('requires skill frontmatter that matches the folder', () => {
	const link = `[demo](${skill})\n`;
	assert.match(problemsOf({ 'AGENTS.md': link, [skill]: '# Demo\n' })[0], /missing frontmatter/);
	assert.match(
		problemsOf({ 'AGENTS.md': link, [skill]: skillText.replace('clinks-demo', 'demo') })[0],
		/name `demo` must equal its folder `clinks-demo`/,
	);
	assert.match(
		problemsOf({ 'AGENTS.md': link, [skill]: '---\nname: clinks-demo\ndescription:\n---\n' })[0],
		/description is empty/,
	);
});

test('keeps finished work out of the root guide', () => {
	assert.match(problemsOf({ 'AGENTS.md': '# root\n\n## Phases\n\n- [x] done\n' })[0], /no list of finished work/);
});

test('reads links outside code only and commands everywhere', () => {
	const text =
		'See [a](a.md), [web](https://example.com) and [top](#top).\n`[b](b.md)`\n```sh\npnpm test # [c](c.md)\n```\n';
	assert.deepEqual(linkTargets(text), ['a.md']);
	assert.deepEqual(pnpmCommands(text + '`pnpm --filter @clinks/web test:e2e`'), [
		{ filters: [], script: 'test' },
		{ filters: ['@clinks/web'], script: 'test:e2e' },
	]);
	assert.deepEqual(frontmatter(skillText), {
		name: 'clinks-demo',
		description: 'Does a thing. Use when the thing is needed.',
	});
});
