import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { test } from 'node:test';
import { cycles, subjectGraph } from './check-cycles.mjs';

const root = new URL('../../apps/mobile/lib/', import.meta.url);
const files = new Set(globSync('**/*.dart', { cwd: root }).map((name) => name.replaceAll('\\', '/')));
const graph = {};
const externals = {};
const nativeAccess =
	/^(?:dart:(?:io|ffi|html)|package:(?:powersync|sqlite_async|http|flutter_secure_storage|biometric_signature|local_auth|firebase_messaging|url_launcher|path_provider|record|sherpa_onnx|flutter_litert_lm|cunning_document_scanner|mobile_scanner)\/)/;

const packagePrefix = 'package:clinks_mobile/';

function importsOf(file, source) {
	const paths = Array.from(source.matchAll(/^\s*(?:import|export|part)\s+([^;]+)/gm)).flatMap(([, directive]) =>
		Array.from(directive.matchAll(/['"]([^'"]+)['"]/g), ([, path]) => path),
	);
	const local = paths
		.filter((path) => !path.includes(':') || path.startsWith(packagePrefix))
		.map((path) =>
			path.startsWith(packagePrefix)
				? posix.normalize(path.slice(packagePrefix.length))
				: posix.join(posix.dirname(file), path),
		);
	return { local, external: paths.filter((path) => path.includes(':') && !path.startsWith(packagePrefix)) };
}

function checkLayer(file, source, { local, external }) {
	for (const path of external) {
		if (/^package:(?:powersync|sqlite_async)\//.test(path))
			assert.match(
				file,
				/^data\/(?:local|sync|workspace)\//,
				'Database SDKs belong to workspace storage and replication',
			);
	}
	if (file !== 'data/local/workspace_writes.dart')
		assert.doesNotMatch(
			source,
			/\.(?:writeTransaction|writeLock)\b/,
			'All local transactions must participate in workspace exit',
		);
	if (file.startsWith('data/') && file !== 'data/local/store.dart')
		assert.doesNotMatch(source, /\b(?:_?db|_?database)\s*\.\s*watch\b/, 'Subscribe via the scoped record store');
	const ui = external.some((path) => /^package:(material_ui|flutter\/(material|widgets|cupertino))/.test(path));
	if (file.startsWith('domain/')) {
		for (const path of local) assert.match(path, /^domain\//, 'Domain rules may only depend on other domain rules');
		for (const path of external) assert.doesNotMatch(path, /^(?:package:|dart:(?:io|ui|ffi|html))/);
	}
	if (file.startsWith('data/') || file === 'backend.dart') {
		assert.equal(ui, false, 'A repository cannot render widgets');
		for (const path of local) assert.match(path, /^(?:data|domain)\//);
	}
	if (file.startsWith('platform/')) {
		for (const path of local) assert.match(path, /^(?:domain|data|platform)\//);
	}
	if (file.startsWith('features/')) {
		assert.doesNotMatch(source, /^\s*part\s+/m, 'Features communicate through explicit Dart imports');
		for (const path of local) {
			assert.match(path, /^(?:features|data|domain|l10n)\//);
			if (!file.startsWith('features/workspace/'))
				assert.doesNotMatch(path, /^features\/workspace\//, 'The shell assembles features');
			assert.doesNotMatch(
				path,
				/^data\/(?:local\/|(?:rows|transport)\.dart$|workspace\/(?:active|connection|repository)\.dart$)/,
			);
		}
		if (file.endsWith('_model.dart')) assert.equal(ui, false, 'A view model cannot construct widgets');
	}
	if (file.startsWith('features/') || (ui && !file.startsWith('platform/'))) {
		for (const path of external) assert.doesNotMatch(path, nativeAccess);
		assert.doesNotMatch(
			source,
			/\.(?:authorized|request|execute|writeTransaction|readTransaction)\s*\(|\.(?:store|db|database)\s*\./,
			'Use a repository from the UI',
		);
	}
}

for (const file of files) {
	const source = readFileSync(new URL(file, root), 'utf8');
	const dependencies = importsOf(file, source);
	graph[file] = dependencies.local;
	externals[file] = dependencies.external;
	test(file, () => {
		for (const path of dependencies.local) assert.ok(files.has(path), 'Missing local module ' + path);
		checkLayer(file, source, dependencies);
	});
}
test('repositories cannot bypass pending writes or introduce a second database connection', () => {
	for (const [file, source] of [
		['data/local/store.dart', 'db.writeTransaction<bool>((tx) async => true);'],
		['data/workspace/connection.dart', 'final write = db.writeTransaction;'],
		['data/workspace/repository.dart', 'db.watch(sql);'],
		['data/sync/read.dart', 'final read = _database.watch;'],
		['backend.dart', "import 'package:powersync/powersync.dart';"],
		['data/tasks/local_tasks.dart', "import 'package:powersync/powersync.dart';"],
		['data/contacts/comments.dart', "export 'package:sqlite_async/sqlite_async.dart';"],
	])
		assert.throws(() => checkLayer(file, source, importsOf(file, source)), assert.AssertionError);
});

test('mobile dependencies are acyclic', () => {
	assert.ok(files.size);
	assert.deepEqual(cycles(graph), []);
	for (const prefix of ['', 'domain/', 'data/', 'features/', 'platform/']) {
		assert.deepEqual(cycles(subjectGraph(graph, prefix)), [], 'Subject cycle inside lib/' + prefix);
	}
});

test('a feature cannot bypass its repository via an export, conditional import, package alias or shared state', () => {
	const file = 'features/team/chat_model.dart';
	for (const source of [
		"export '../../data/rows.dart';",
		"import '../../data/local/records.dart';",
		"import '../../data/transport.dart';",
		"import '../../platform/camera_page.dart';",
		"import '../workspace/workspace_model.dart';",
		"import 'package:mobile_scanner/mobile_scanner.dart';",
		"import 'safe.dart' if (dart.library.io) 'dart:io';",
		"import 'package:clinks_mobile/backend.dart';",
		"part of '../../home.dart';",
		"import 'package:material_ui/material_ui.dart';",
	])
		assert.throws(() => checkLayer(file, source, importsOf(file, source)), assert.AssertionError);
});

// A port can pull native code back into the UI via an otherwise innocent export.
function checkFeatureDependencies(graph, externals) {
	const seen = new Set();
	function visit(file, chain) {
		if (seen.has(file)) return;
		seen.add(file);
		for (const path of externals[file] ?? [])
			assert.doesNotMatch(path, nativeAccess, [...chain, file, path].join(' → '));
		for (const dependency of graph[file] ?? []) visit(dependency, [...chain, file]);
	}
	for (const file of Object.keys(graph)) if (file.startsWith('features/')) visit(file, []);
}
test('feature dependencies remain independent of platform SDKs, storage and transport', () => {
	checkFeatureDependencies(graph, externals);
	assert.throws(
		() =>
			checkFeatureDependencies(
				{
					'features/chat/view.dart': ['data/chat/port.dart'],
					'data/chat/port.dart': ['data/chat/adapter.dart'],
				},
				{ 'data/chat/adapter.dart': ['package:powersync/powersync.dart'] },
			),
		/features\/chat\/view\.dart.*powersync/,
	);
});
