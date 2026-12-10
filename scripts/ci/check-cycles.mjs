import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * The domain package holds pure rules and types; its modules import each other, but never in a circle, so each
 * subject can be read (and later split or moved) on its own. Type-only imports count too.
 */
const folders = ['packages/domain/src'];

/** The relative modules a source file imports (`./x.ts`), type-only ones included. */
export function importsOf(source) {
	return [...source.matchAll(/(?:import|export)[^'";]*?from\s+'(\.\/[^']+\.ts)'/g)].map((match) => match[1].slice(2));
}

/** Every circle in the graph, each as its modules in order with the first one repeated at the end. */
export function cycles(graph) {
	const found = new Map();
	const state = new Map();
	const stack = [];
	function visit(node) {
		state.set(node, 'open');
		stack.push(node);
		for (const next of graph[node] ?? []) {
			if (state.get(next) === 'open') {
				const circle = stack.slice(stack.indexOf(next));
				const start = circle.indexOf([...circle].sort()[0]);
				const key = [...circle.slice(start), ...circle.slice(0, start)];
				found.set(key.join(' → '), [...key, key[0]]);
			} else if (!state.has(next)) visit(next);
		}
		stack.pop();
		state.set(node, 'done');
	}
	for (const node of Object.keys(graph)) if (!state.has(node)) visit(node);
	return [...found.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	let failed = false;
	for (const folder of folders) {
		const graph = Object.fromEntries(
			readdirSync(folder)
				.filter((name) => name.endsWith('.ts'))
				.map((name) => [name, importsOf(readFileSync(join(folder, name), 'utf8'))]),
		);
		for (const circle of cycles(graph)) {
			failed = true;
			console.error(`${folder}: import cycle ${circle.join(' → ')}`);
		}
	}
	if (failed) process.exit(1);
}
