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

/** Splits `source` at commas outside brackets, braces, parentheses and strings. */
function splitTopLevel(source) {
	const parts = [];
	let depth = 0;
	let quote = '';
	let start = 0;
	for (let i = 0; i < source.length; i++) {
		const char = source[i];
		if (quote) {
			if (char === '\\') i++;
			else if (char === quote) quote = '';
		} else if (char === "'" || char === '"' || char === '`') quote = char;
		else if ('([{'.includes(char)) depth++;
		else if (')]}'.includes(char)) depth--;
		else if (char === ',' && depth === 0) {
			parts.push(source.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(source.slice(start));
	return parts.map((part) => part.trim()).filter(Boolean);
}

/** The destructured names of `let { … } = $props()`, without `children` and the rest. */
export function propNames(source) {
	const call = source.indexOf('$props()');
	if (call < 0) return [];
	const open = source.lastIndexOf('let {', call);
	if (open < 0) return [];
	let depth = 0;
	let close = open + 4;
	for (; close < call; close++) {
		if (source[close] === '{') depth++;
		else if (source[close] === '}' && --depth === 0) break;
	}
	return splitTopLevel(source.slice(open + 5, close))
		.filter((entry) => !entry.startsWith('...'))
		.map((entry) => entry.split(/[=:]/)[0].trim())
		.filter((name) => name && !exempt.has(name));
}

/** What the rules measure in one component. */
export function measure(source) {
	return {
		props: propNames(source).length,
		state: source.match(/\$state(?:\.raw)?\s*[(<]/g)?.length ?? 0,
		lines: source.split('\n').length - (source.endsWith('\n') ? 1 : 0),
	};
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
			.map((path) => [relative('.', path), measure(readFileSync(path, 'utf8'))]),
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
