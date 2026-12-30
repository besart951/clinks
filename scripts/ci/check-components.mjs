import { sourceScripts } from './source-scripts.mjs';
import ts from 'typescript';
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * The component rules of apps/web/AGENTS.md as a check: at most four props, eight `$state` fields and 400 lines per
 * component. Components over a limit today are listed in component-limits.json with their current value; that list
 * is a ratchet: an entry may only shrink, and `--update` writes it down when it did.
 */
export const limits = { props: 4, state: 8, lines: 400 };

const roots = ['apps/web/src', 'packages/ui/src/lib/kit'];
const baselinePath = 'scripts/ci/component-limits.json';
/** Content and pass-through are not configuration. */
const exempt = new Set(['children']);

function runeCalls(source, file) {
	const props = [];
	let state = 0;
	function visit(node) {
		if (ts.isCallExpression(node)) {
			const callee = node.expression;
			if (ts.isIdentifier(callee) && callee.text === '$props') {
				const declaration = node.parent;
				if (!ts.isVariableDeclaration(declaration) || !ts.isObjectBindingPattern(declaration.name))
					throw new Error(file + ': destructure $props() to make the public interface measurable');
				for (const binding of declaration.name.elements) {
					if (binding.dotDotDotToken) continue;
					const key = binding.propertyName ?? binding.name;
					const name = ts.isIdentifier(key) || ts.isStringLiteral(key) ? key.text : key.getText();
					if (!exempt.has(name)) props.push(name);
				}
			}
			if (ts.isIdentifier(callee) && callee.text === '$state') state++;
			if (
				ts.isPropertyAccessExpression(callee) &&
				ts.isIdentifier(callee.expression) &&
				callee.expression.text === '$state' &&
				callee.name.text === 'raw'
			)
				state++;
		}
		ts.forEachChild(node, visit);
	}
	for (const script of sourceScripts(source, file)) visit(script);
	return { props, state };
}

export function propNames(source) {
	return runeCalls(source, 'Component.svelte').props;
}

export function measure(source, file = 'Component.svelte') {
	const { props, state } = runeCalls(source, file);
	return { props: props.length, state, lines: source.split('\n').length - (source.endsWith('\n') ? 1 : 0) };
}

function components(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return components(path);
		return name.endsWith('.svelte') ? [path] : [];
	});
}

/**
 * Compares each component with the limits and its baseline entry. Returns the problems and the tightened baseline
 * (entries only shrink, files at or under every limit drop out).
 */
export function check(measured, baseline) {
	const problems = [];
	const next = {};
	for (const [path, values] of Object.entries(measured)) {
		const known = baseline[path] ?? {};
		for (const [metric, value] of Object.entries(values)) {
			const limit = limits[metric];
			const allowed = Math.max(limit, known[metric] ?? limit);
			if (value > allowed)
				problems.push(
					known[metric]
						? `${path}: ${metric} ${value} – grew past its listed ${known[metric]} (limit ${limit})`
						: `${path}: ${metric} ${value} – over the limit of ${limit}`,
				);
			else if (known[metric] && value < known[metric])
				problems.push(`${path}: ${metric} shrank from ${known[metric]} to ${value} – run with --update`);
			if (value > limit) (next[path] ??= {})[metric] = Math.min(value, allowed);
		}
	}
	for (const path of Object.keys(baseline))
		if (!measured[path]) problems.push(`${path}: listed but gone – run with --update`);
	return { problems, next };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const measured = Object.fromEntries(
		roots
			.flatMap(components)
			.sort()
			.map((path) => [relative('.', path), measure(readFileSync(path, 'utf8'), path)]),
	);
	const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
	const { problems, next } = check(measured, baseline);
	if (process.argv.includes('--update')) {
		writeFileSync(baselinePath, JSON.stringify(next, null, 2) + '\n');
		const growing = problems.filter((problem) => !problem.includes('--update'));
		if (growing.length) {
			console.error(growing.join('\n'));
			process.exit(1);
		}
	} else if (problems.length) {
		console.error(
			`Component rules (apps/web/AGENTS.md › Svelte 5): ${limits.props} props, ${limits.state} $state, ${limits.lines} lines.\n` +
				problems.join('\n'),
		);
		process.exit(1);
	}
}
