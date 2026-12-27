import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { staticBuild } from '../../apps/web/static-build.ts';

const config = new URL('../../apps/desktop/src-tauri/tauri.conf.json', import.meta.url);
const { app, build } = JSON.parse(readFileSync(config, 'utf8'));

test('Tauri opens a file path that WebKit preserves during hash navigation', () => {
	// Tauri strips a bare "index.html". WebKit then disagrees on "/" vs "" for the custom scheme.
	const entry = app.windows[0].url;
	assert.equal(entry, '/index.html');
	const login = new URL('#/login', new URL(entry, 'tauri://localhost'));
	assert.equal(login.href, 'tauri://localhost/index.html#/login');
});

test('Tauri bundles its own build without web updates', () => {
	const web = new URL('../../apps/web/', import.meta.url);
	const { scripts } = JSON.parse(readFileSync(new URL('package.json', web), 'utf8'));
	assert.equal(build.beforeBuildCommand, 'pnpm --filter @clinks/web build:desktop');
	assert.match(scripts['build:desktop'], /\bvite build --mode desktop\b/);
	const target = staticBuild({ command: 'build', mode: 'desktop' }, false);
	assert.equal(new URL(build.frontendDist, config).href, new URL(target.pages, web).href);
	assert.notEqual(target.pages, 'build');
	assert.equal(target.standalone, true);
	assert.equal(target.register, false);
	assert.equal(target.pollInterval, 0);
	assert.throws(() => staticBuild({ command: 'build', mode: 'desktop' }, true));
});

test('web releases keep offline support while the single file and dev server skip registration', () => {
	const release = { command: 'build', mode: 'production' };
	assert.deepEqual(staticBuild(release, false), {
		pages: 'build',
		standalone: false,
		register: true,
		pollInterval: 300_000,
	});
	assert.deepEqual(staticBuild(release, true), {
		pages: 'build-artifact',
		standalone: true,
		register: false,
		pollInterval: 0,
	});
	assert.equal(staticBuild({ command: 'serve', mode: 'development' }, false).register, false);
});
