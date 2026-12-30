import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { workspaceDependencies } from '../../scripts/ci/workspace-sources.mjs';

const root = new URL('../../', import.meta.url);
const dockerfile = readFileSync(new URL('Dockerfile', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const packages = new Map();
for (const parent of ['apps', 'packages']) {
	for (const dir of readdirSync(new URL(parent + '/', root), { withFileTypes: true })) {
		if (!dir.isDirectory()) continue;
		const path = parent + '/' + dir.name;
		const file = new URL(path + '/package.json', root);
		if (!existsSync(file)) continue;
		const manifest = JSON.parse(readFileSync(file, 'utf8'));
		packages.set(manifest.name, { path, manifest });
	}
}

function dependencies(names, development = false) {
	const required = new Set(names);
	for (const name of required) {
		const { manifest } = packages.get(name);
		for (const dependency of workspaceDependencies(manifest)) required.add(dependency);
		if (development)
			for (const dependency of Object.keys(manifest.devDependencies ?? {})) {
				if (packages.has(dependency)) required.add(dependency);
			}
	}
	return [...required].map((name) => packages.get(name).path);
}

function stage(name) {
	const section = dockerfile.split(/^FROM .+ AS /m).find((s) => s.startsWith(name + '\n'));
	assert.ok(section, 'missing stage ' + name);
	return section;
}

test('installs the whole workspace graph before copying source files', () => {
	const manifests = stage('manifests');
	for (const path of dependencies(['@clinks/api', '@clinks/collab', '@clinks/web'], true)) {
		const file = path + '/package.json';
		assert.ok(manifests.includes('COPY ' + file + ' ' + file), 'missing workspace manifest ' + file);
	}
});

test('ships the API and collaboration runtime with its transitive sources and assets', () => {
	const runtime = stage('workspace');
	const paths = ['localization', 'packages/db/migrations'];
	for (const path of dependencies(['@clinks/api', '@clinks/collab'])) {
		paths.push(path + '/src');
		if (existsSync(new URL(path + '/assets', root))) paths.push(path + '/assets');
	}
	for (const path of paths) assert.ok(runtime.includes('COPY ' + path + ' ' + path), 'missing runtime path ' + path);
});

test('the web build does not copy unrelated files from the root of the checkout', () => {
	assert.doesNotMatch(stage('web'), /^COPY\s+\.\/?\s/m);
});
