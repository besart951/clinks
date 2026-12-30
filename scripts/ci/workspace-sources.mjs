import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';

export function sourceFolders() {
	return ['apps', 'packages'].flatMap((root) =>
		readdirSync(root, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => root + '/' + entry.name + '/src')
			.filter((folder) => existsSync(folder)),
	);
}

// Build-time tooling may depend on the applications. Only production dependencies
// and peers of shipped source code contribute to the package graph.
export function workspaceDependencies({ dependencies, peerDependencies, optionalDependencies }) {
	return Object.keys({ ...dependencies, ...peerDependencies, ...optionalDependencies }).filter((name) =>
		name.startsWith('@clinks/'),
	);
}

export function workspaceSource(folder) {
	const manifest = resolve(folder, '../package.json');
	const config = JSON.parse(readFileSync(manifest, 'utf8'));
	const name = config.name;
	const dependencies = workspaceDependencies(config);
	const resolver = createRequire(manifest);
	const ownExports = new Map();
	return {
		name,
		dependencies,
		localPath({ local, external }, problems) {
			if (local) return local;
			const target = /^@clinks\/[^/]+/.exec(external)?.[0];
			if (!target) return;
			if (target !== name) {
				if (!dependencies.includes(target)) problems.push('undeclared workspace dependency ' + target);
				return;
			}
			// A package referring to itself through its public exports still has a local edge.
			if (!ownExports.has(external)) {
				const modulePath = resolver.resolve(external.split('?')[0]);
				ownExports.set(external, relative(folder, modulePath).replaceAll('\\', '/'));
			}
			return ownExports.get(external);
		},
	};
}
