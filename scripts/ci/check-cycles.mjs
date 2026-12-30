import { readFileSync, readdirSync } from 'node:fs';
import { inspectModule, localFile } from './module-boundaries.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { sourceFolders, workspaceSource } from './workspace-sources.mjs';

export function dependencies(source, file, web = false) {
	return inspectModule(source, file, web ? 'apps/web/src' : undefined).imports;
}

/**
 * A cycle between subjects can hide behind different files, for example a rule using an invoice type
 * while another invoice file imports the rule's subject. Count both type and value edges.
 */
export function subjectGraph(graph, prefix = '') {
	const result = new Map();
	for (const [file, dependencies] of Object.entries(graph)) {
		if (!file.startsWith(prefix)) continue;
		const [subject] = file.slice(prefix.length).split('/');
		const edges = result.get(subject) ?? new Set();
		result.set(subject, edges);
		for (const dependency of dependencies) {
			if (!dependency.startsWith(prefix)) continue;
			const [target] = dependency.slice(prefix.length).split('/');
			if (subject !== target) edges.add(target);
		}
	}
	return Object.fromEntries([...result].map(([subject, targets]) => [subject, [...targets]]));
}

/** Back edges in a depth-first traversal, each as its modules in order with the first one repeated at the end. */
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

const groupedSources = new Map([
	['packages/domain/src', ['']],
	['packages/contracts/src', ['']],
	['apps/api/src', ['', 'services/', 'routes/', 'adapters/']],
	[
		'apps/web/src',
		[
			'',
			'lib/',
			'lib/components/',
			'lib/features/',
			'lib/data/',
			'lib/demo/',
			'lib/composition/',
			'lib/sync/',
			'routes/',
		],
	],
]);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	let failed = false;
	const packages = {};
	for (const folder of sourceFolders()) {
		const graph = {};
		const project = workspaceSource(folder);
		packages[project.name] = project.dependencies;
		const files = new Set(
			readdirSync(folder, { recursive: true })
				.filter((name) => /\.(?:ts|svelte|m?js)$/.test(name))
				.map((name) => name.replaceAll('\\', '/')),
		);
		for (const name of files) {
			const { imports, problems } = inspectModule(readFileSync(join(folder, name), 'utf8'), name, folder);
			graph[name] = imports.flatMap((entry) => {
				const local = project.localPath(entry, problems);
				return local ? (localFile(local, files) ?? []) : [];
			});
			for (const problem of problems) {
				failed = true;
				console.error(folder + '/' + name + ': ' + problem);
			}
		}
		if (folder === 'packages/domain/src') {
			for (const file of files)
				if (!file.includes('/')) {
					failed = true;
					console.error(folder + '/' + file + ' needs a domain folder');
				}
		}
		for (const prefix of groupedSources.get(folder) ?? []) {
			const subjects = subjectGraph(graph, prefix);
			if (folder === 'packages/domain/src' && subjects.shared?.length) {
				failed = true;
				console.error('Shared domain values depend on ' + subjects.shared.join(', '));
			}
			for (const circle of cycles(subjects)) {
				failed = true;
				console.error(folder + '/' + prefix + ' subject cycle ' + circle.join(' → '));
			}
		}
		for (const circle of cycles(graph)) {
			failed = true;
			console.error(`${folder}: import cycle ${circle.join(' → ')}`);
		}
	}
	for (const cycle of cycles(packages)) {
		failed = true;
		console.error('Workspace package cycle ' + cycle.join(' → '));
	}
	if (failed) process.exit(1);
}
