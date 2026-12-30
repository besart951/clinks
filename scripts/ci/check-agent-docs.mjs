import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Keeps the files coding agents read true and small: every `AGENTS.md` and every `clinks-*` skill. A guide is loaded
 * into each session before the task starts, so a dead link, a command that no longer exists or a list that keeps
 * growing costs every later change.
 */

/** Largest size in bytes. A file that needs more moves detail into a linked file or a skill. */
export const budgets = { root: 16_000, guide: 12_000, skill: 8_000, description: 1024 };

const pnpmBuiltins = new Set(['install', 'exec', 'dlx', 'add', 'remove', 'update', 'audit', 'run', 'store', 'why']);
const fence = /^```/;

/** Markdown outside fenced code: links are only read there. */
function prose(text) {
	let fenced = false;
	return text
		.split('\n')
		.filter((line) => {
			if (fence.test(line.trim())) {
				fenced = !fenced;
				return false;
			}
			return !fenced;
		})
		.join('\n');
}

export function linkTargets(text) {
	const body = prose(text).replace(/`[^`\n]*`/g, '');
	const targets = [];
	for (const match of body.matchAll(/\]\(([^)\s]+)\)/g)) targets.push(match[1]);
	for (const match of body.matchAll(/^\[[^\]]+\]:\s*(\S+)/gm)) targets.push(match[1]);
	return targets.filter((target) => !/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)).map((target) => target.split('#')[0]);
}

/** `pnpm` invocations as { filter, script }, from code spans and code blocks alike. */
export function pnpmCommands(text) {
	const commands = [];
	for (const match of text.matchAll(/\bpnpm((?:\s+--filter\s+\S+)*)\s+([a-z][\w:-]*)/g)) {
		const filters = [...match[1].matchAll(/--filter\s+(\S+)/g)].map((filter) => filter[1]);
		commands.push({ filters, script: match[2] });
	}
	return commands;
}

export function frontmatter(text) {
	const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
	if (!match) return null;
	const fields = {};
	for (const line of match[1].split('\n')) {
		const field = /^([a-z-]+):\s*(.*)$/.exec(line);
		if (field) fields[field[1]] = field[2].trim();
	}
	return fields;
}

function scriptsOf(root, packages, filter) {
	if (filter.includes('<')) return null;
	return packages.get(filter) ?? (existsSync(join(root, filter)) ? readScripts(join(root, filter)) : undefined);
}

function readScripts(directory) {
	const file = join(directory, 'package.json');
	return existsSync(file) ? new Set(Object.keys(JSON.parse(readFileSync(file, 'utf8')).scripts ?? {})) : undefined;
}

/**
 * @param {string} root repository root
 * @param {string[]} files repository-relative paths of the guides and skills
 * @param {Map<string, Set<string>>} packages workspace package name → its scripts
 * @returns {string[]} one message per problem
 */
export function checkAgentDocs(root, files, packages) {
	const problems = [];
	const rootScripts = readScripts(root) ?? new Set();
	const linked = new Set();
	const texts = new Map(files.map((file) => [file, readFileSync(join(root, file), 'utf8')]));

	for (const [file, text] of texts) {
		const isSkill = posix.basename(file) === 'SKILL.md';
		const limit = file === 'AGENTS.md' ? budgets.root : isSkill ? budgets.skill : budgets.guide;
		const size = Buffer.byteLength(text);
		if (size > limit)
			problems.push(`${file}: ${size} bytes, budget ${limit}. Move detail into a linked file or a skill.`);

		for (const target of linkTargets(text)) {
			const path = resolve(root, dirname(file), target);
			if (!existsSync(path)) problems.push(`${file}: link to ${target} does not exist.`);
			else linked.add(relative(root, statSync(path).isDirectory() ? join(path, 'SKILL.md') : path));
		}

		for (const { filters, script } of pnpmCommands(text)) {
			if (pnpmBuiltins.has(script)) continue;
			if (filters.length === 0) {
				if (!rootScripts.has(script)) problems.push(`${file}: \`pnpm ${script}\` is not a script of the root package.`);
				continue;
			}
			for (const filter of filters) {
				const scripts = scriptsOf(root, packages, filter);
				if (scripts === null) continue;
				if (!scripts) problems.push(`${file}: no workspace package ${filter}.`);
				else if (!scripts.has(script)) problems.push(`${file}: ${filter} has no script \`${script}\`.`);
			}
		}

		if (isSkill) {
			const fields = frontmatter(text);
			const folder = posix.basename(posix.dirname(file));
			if (!fields) problems.push(`${file}: missing frontmatter with name and description.`);
			else {
				if (fields.name !== folder)
					problems.push(`${file}: name \`${fields.name}\` must equal its folder \`${folder}\`.`);
				if (!fields.description) problems.push(`${file}: description is empty; agents choose a skill by it.`);
				else if (fields.description.length > budgets.description)
					problems.push(`${file}: description is longer than ${budgets.description} characters.`);
			}
		}
	}

	for (const file of files) {
		if (file !== 'AGENTS.md' && !linked.has(file))
			problems.push(`${file}: nothing links to it. Link it from the root AGENTS.md or the guide of its folder.`);
	}
	if (/^## Phases$/m.test(texts.get('AGENTS.md') ?? ''))
		problems.push('AGENTS.md: no list of finished work here; the closed issue and its PR are the record.');
	return problems;
}

function repositoryFiles(root) {
	const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
		cwd: root,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	}).split('\n');
	const guides = tracked.filter((file) => posix.basename(file) === 'AGENTS.md');
	const skills = tracked.filter((file) => /^\.agents\/skills\/clinks-[^/]+\/SKILL\.md$/.test(file));
	const packages = new Map();
	for (const file of tracked) {
		if (!/^(?:apps|packages|tools)\/[^/]+\/package\.json$/.test(file)) continue;
		const manifest = JSON.parse(readFileSync(join(root, file), 'utf8'));
		packages.set(manifest.name, new Set(Object.keys(manifest.scripts ?? {})));
	}
	return { files: [...guides, ...skills].filter((file) => existsSync(join(root, file))), packages };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
	const { files, packages } = repositoryFiles(root);
	const problems = checkAgentDocs(root, files, packages);
	if (problems.length > 0) {
		console.error(
			'Agent guides (AGENTS.md › Skills and guides):\n' + problems.map((problem) => '  ' + problem).join('\n'),
		);
		process.exit(1);
	}
	console.log(`agent guides: ${files.length} files ok`);
}
