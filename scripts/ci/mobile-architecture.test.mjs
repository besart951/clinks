import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { test } from 'node:test';
import { cycles } from './check-cycles.mjs';

const root = new URL('../../apps/mobile/lib/', import.meta.url);
const files = globSync('**/*.dart', { cwd: root }).map((name) => name.replaceAll('\\', '/'));
const graph = {};

for (const file of files) {
	const source = readFileSync(new URL(file, root), 'utf8');
	const imports = Array.from(source.matchAll(/^\s*(?:import|export|part)\s+['"]([^'"]+)['"]/gm), (m) => m[1]);
	const local = imports
		.filter((path) => !path.includes(':') || path.startsWith('package:clinks_mobile/'))
		.map((path) =>
			path.startsWith('package:') ? path.slice('package:clinks_mobile/'.length) : posix.join(posix.dirname(file), path),
		);
	graph[file] = local;
	const ui =
		imports.some((path) => /^package:(material_ui|flutter\/(material|widgets|cupertino))/.test(path)) ||
		/^\s*part of /m.test(source);
	test(file, () => {
		for (const path of local) assert.ok(files.includes(path), `Missing local module ${path}`);
		if (file.startsWith('domain/')) {
			for (const path of local) assert.ok(path.startsWith('domain/'), `Rule imports ${path}`);
			for (const path of imports) assert.doesNotMatch(path, /^(?:package:|dart:(?:io|ui|ffi|html))/);
		}
		if (file.startsWith('data/')) {
			assert.equal(ui, false, 'A repository cannot render widgets');
			for (const path of local) assert.doesNotMatch(path, /^(?:features\/|backend\.dart$|workspace\.dart$)/);
		}
		if (ui || file.startsWith('features/')) {
			for (const path of imports)
				assert.doesNotMatch(path, /^package:(?:powersync|http|flutter_secure_storage|biometric_signature)\//);
			assert.doesNotMatch(
				source,
				/\.(?:authorized|request|execute|writeTransaction|readTransaction)\s*\(|\.(?:store|db|database)\s*\./,
				'Use a repository from the UI',
			);
		}
	});
}
test('mobile dependencies are acyclic', () => {
	assert.ok(files.length);
	assert.deepEqual(cycles(graph), []);
});
