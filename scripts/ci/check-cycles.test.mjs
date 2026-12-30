import { workspaceDependencies, workspaceSource } from './workspace-sources.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectModule, localFile } from './module-boundaries.mjs';
import { cycles, dependencies, subjectGraph } from './check-cycles.mjs';

test('reads value, type and re-export imports of sibling modules', () => {
	const source = `import { a } from './a.ts';
import type { B } from './b.ts';
import { c, type D } from './c.ts';
export { e } from './e.ts';
import { x } from '@clinks/other';`;
	assert.deepEqual(dependencies(source, 'index.ts'), [
		{ local: 'a.ts' },
		{ local: 'b.ts' },
		{ local: 'c.ts' },
		{ local: 'e.ts' },
		{ external: '@clinks/other' },
	]);
});

test('finds each circle once, whatever module it is entered from', () => {
	const graph = { 'a.ts': ['b.ts'], 'b.ts': ['c.ts'], 'c.ts': ['a.ts', 'd.ts'], 'd.ts': [], 'e.ts': ['c.ts'] };
	assert.deepEqual(cycles(graph), [['a.ts', 'b.ts', 'c.ts', 'a.ts']]);
	assert.deepEqual(cycles({ 'a.ts': ['b.ts'], 'b.ts': [] }), []);
});

test('resolves parent paths and catches imports that leave the domain', () => {
	const deps = dependencies(
		`import "../common.ts";
 type Ref=import('./types.ts').Ref;
 // import './ignored.ts';
 const load=()=>import('../../db.ts');`,
		'nested/file.ts',
	);
	assert.deepEqual(deps, [{ local: 'common.ts' }, { local: 'nested/types.ts' }, { external: '../../db.ts' }]);
});

test('resolves the web alias only within the web source tree', () => {
	const source = "import type { Workspace } from '#lib/workspace.svelte';";
	assert.deepEqual(dependencies(source, 'lib/features/reader.ts', true), [{ local: 'lib/workspace.svelte' }]);
	assert.deepEqual(dependencies(source, 'rule.ts'), [{ external: '#lib/workspace.svelte' }]);
});

test('reads both Svelte scripts, resolves aliases and ignores markup and comments', () => {
	const source = [
		'<script module lang="ts">export {x} from "$lib/data/index.js";</script>',
		'<script lang="ts">import App from "#lib/App.svelte"; // localStorage',
		'const load = () => import("./model.svelte");</script>',
		'<p>fetch("demo")</p>',
	].join('\n');
	const { imports, problems } = inspectModule(source, 'routes/+page.svelte', 'apps/web/src');
	const files = new Set(['lib/data/index.ts', 'lib/App.svelte', 'routes/model.svelte.ts']);
	assert.deepEqual(
		imports.map(({ local }) => localFile(local, files)),
		[...files],
	);
	assert.deepEqual(problems, []);
});

test('the domain is closed and apps and packages never import a sibling app', () => {
	for (const [root, file, source] of [
		['packages/domain/src', 'nested/a.ts', 'export type A=import("@clinks/db").A'],
		['packages/domain/src', 'a.ts', 'import "../test/a.ts"'],
		['packages/ui/src', 'lib/a.ts', 'import "../../../../apps/web/src/lib/a.ts"'],
		['apps/web/src', 'lib/a.ts', 'export * from "@clinks/api/app"'],
		['apps/api/src', 'routes/a.ts', 'import("../../../collab/src/main.ts")'],
	])
		assert.equal(inspectModule(source, file, root).problems.length, 1, source);
});

test('services expose narrowly chosen capabilities and routes call only injected operations', () => {
	const check = (file, source) => inspectModule(source, file, 'apps/api/src').problems.length;
	assert.equal(check('services/auth/a.ts', 'class A { constructor(services: Services) {} }'), 1);
	assert.equal(check('services/a.ts', 'class A { #resources: Services; }'), 1);
	assert.equal(check('services/a.ts', 'type Clock = Pick<Services, "now">; type Db = Services["db"];'), 0);
	assert.equal(check('services/a.ts', 'import type { Env } from "../routes/helpers.ts"'), 1);
	assert.equal(check('routes/a.ts', 'import type { Caller } from "../services/context.ts"'), 0);
	assert.equal(check('routes/a.ts', 'import { load } from "../services/context.ts"'), 1);
	assert.equal(check('routes/a.ts', 'import("@clinks/db/client")'), 1);
	assert.equal(check('http/session.ts', 'import {query} from "@clinks/db/client"'), 1);
	assert.equal(check('services/auth/a.ts', 'import type { Headers } from "../../http/session.ts"'), 1);
});

test('provider SDKs and their adapters stay outside HTTP and use cases', () => {
	const check = (file, source) => inspectModule(source, file, 'apps/api/src').problems.length;
	for (const file of ['routes/media.ts', 'services/delivery/mail.ts', 'http/upload.ts']) {
		for (const path of [
			'stripe',
			'nodemailer',
			'imapflow',
			'mailparser',
			'jose',
			'@aws-sdk/client-s3',
			'node:child_process',
			'node:fs/promises',
			'fs',
			'node:dns/promises',
			'@clinks/contract-pdf',
			'@clinks/contract-pdf/node-assets',
			'@clinks/invoice-pdf/render',
		])
			assert.equal(check(file, 'import("' + path + '")'), 1);
	}
	for (const source of [
		'fetch(endpoint)',
		'globalThis.fetch(endpoint)',
		'setInterval(run, 1000)',
		'import("../../runtime/periodic.ts")',
	]) {
		assert.equal(check('services/media/worker.ts', source), 1);
	}
	assert.equal(check('services/media/worker.ts', 'transport.fetch(key)'), 0);
	assert.equal(check('adapters/push/firebase.ts', 'fetch(endpoint)'), 0);
	assert.equal(check('services/media/worker.ts', 'import type {Bucket} from "../../adapters/media/s3.ts"'), 1);
	assert.equal(check('services/media/worker.ts', 'import type {MediaBucket} from "../ports/media-files.ts"'), 0);
	assert.equal(check('services/ports/mail.ts', 'import type {Services} from "../context.ts"'), 1);
	assert.equal(
		check('services/ports/contract-pdf.ts', 'import type {ContractCertificate} from "@clinks/contract-pdf"'),
		0,
	);
	assert.equal(
		check('adapters/finance/invoice-pdf.ts', 'import {renderInvoicePdf} from "@clinks/invoice-pdf/render"'),
		0,
	);
	assert.equal(check('adapters/media/s3.ts', 'import {S3Client} from "@aws-sdk/client-s3"'), 0);
	assert.equal(check('composition/index.ts', 'import {store} from "../adapters/media/s3.ts"'), 0);
});

test('screens cannot bypass adapters, and adapters never reach back into screens', () => {
	for (const source of [
		'await fetch("/data")',
		'sessionStorage.clear()',
		'window.localStorage.getItem(key)',
		'globalThis["indexedDB"]',
	]) {
		assert.equal(inspectModule(source, 'lib/features/m.ts', 'apps/web/src').problems.length, 1);
		assert.equal(inspectModule(source, 'lib/platform/m.ts', 'apps/web/src').problems.length, 0);
	}
	assert.deepEqual(
		inspectModule('await repo.fetch(); const key = "localStorage";', 'lib/features/m.ts', 'apps/web/src').problems,
		[],
	);
	assert.equal(inspectModule('import "#lib/features/m.ts"', 'lib/data/a.ts', 'apps/web/src').problems.length, 1);
});

test('feature models depend on selected operations, views cannot bypass adapters', () => {
	const check = (file, src) => inspectModule(src, file, 'apps/web/src').problems;
	const model = 'lib/features/documents/list.svelte.ts';
	for (const source of [
		'import {toast} from "svelte-sonner";',
		'function load(workspace: Workspace) {}',
		'type Unsafe = WorkspaceApi;',
		'type Escape = Partial<Workspace>;',
		'import type {ApiClient} from "../../data/api-client.ts";',
		'import("#lib/demo/backend");',
		'import { browserFileCache } from "#lib/platform/file-cache.ts";',
		'import { Session } from "#lib/backend/remote";',
	])
		assert.equal(check(model, source).length, 1, source);
	assert.deepEqual(check(model, 'type View = Pick<Workspace,"t"> & { api: Pick<Workspace["api"],"invoices"> };'), []);
	assert.equal(
		check('routes/(app)/a/+page.svelte', '<script>import {open} from "$lib/sync/connector";</script>').length,
		1,
	);
	assert.equal(check('lib/demo/a.ts', 'function service(cache:WorkspaceCache){}').length, 1);
	assert.deepEqual(check('lib/demo/a.ts', 'function service(cache:TableReader){}'), []);
	assert.equal(check('lib/backend/a.ts', 'import {toast} from "svelte-sonner";').length, 1);
	assert.equal(check('lib/data/b.ts', 'import type { Workspace } from "../workspace-context.ts";').length, 1);
});

test('finds circular domain dependencies even when the individual files are acyclic', () => {
	const files = {
		'contacts/merge/entries.ts': ['contacts/address.ts', 'finance/billing-mode.ts', 'finance/money.ts'],
		'contacts/address.ts': ['shared/records.ts'],
		'finance/invoices.ts': ['contacts/address.ts'],
		'finance/billing-mode.ts': [],
		'finance/money.ts': ['shared/records.ts'],
		'shared/records.ts': [],
	};
	assert.deepEqual(cycles(files), []);
	assert.deepEqual(subjectGraph(files), {
		contacts: ['finance', 'shared'],
		finance: ['contacts', 'shared'],
		shared: [],
	});
	assert.deepEqual(cycles(subjectGraph(files)), [['contacts', 'finance', 'contacts']]);
	files['finance/invoices.ts'] = ['shared/records.ts'];
	assert.deepEqual(cycles(subjectGraph(files)), []);
});

test('checks feature areas within a layer separately from the application graph', () => {
	const graph = {
		'services/booking/messages.ts': ['services/mail/outbox.ts', 'i18n.ts'],
		'services/mail/reminders.ts': ['services/booking/patient.ts'],
		'services/booking/patient.ts': [],
		'services/mail/outbox.ts': [],
		'routes/booking/save.ts': ['composition/services.ts'],
		'composition/services.ts': ['services/booking/messages.ts'],
	};
	assert.deepEqual(cycles(subjectGraph(graph)), []);
	assert.deepEqual(cycles(subjectGraph(graph, 'services/')), [['booking', 'mail', 'booking']]);
	assert.deepEqual(subjectGraph(graph, 'routes/'), { booking: [] });
});

test('only browser composition selects demo adapters and feature models stay independent of components', () => {
	const check = (file, source) => inspectModule(source, 'lib/' + file, 'apps/web/src').problems;
	const load = 'import("../demo/backend.ts")';
	assert.deepEqual(check('composition/workspace.ts', load), []);
	assert.equal(check('data/client.ts', load).length, 1);
	assert.equal(
		check('data/parties/view.ts', 'import type { Session } from "#lib/session/session.svelte.ts"').length,
		1,
	);
	for (const file of ['data/assets.ts', 'demo/docs/pdfs.ts']) {
		assert.equal(check(file, 'import { browserFileCache } from "#lib/platform/file-cache.ts"').length, 1);
		assert.equal(check(file, 'import("$lib/platform/web-storage")').length, 1);
		assert.deepEqual(check(file, 'import type { OfflineFiles } from "#lib/platform/types.ts"'), []);
	}
	assert.equal(check('platform/photos.ts', 'import type { Album } from "$lib/data/photos"').length, 1);
	assert.equal(
		check('features/photos/model.ts', 'import type { Photo } from "../../components/Photo.svelte"').length,
		1,
	);
	assert.equal(check('composition/photos.ts', 'import "$lib/features/photos/model.ts"').length, 1);
	assert.equal(check('components/Pairing.svelte', '<script lang="ts">const qr = import("qrcode");</script>').length, 1);
	assert.deepEqual(check('platform/qr-images.ts', 'const qr=import("qrcode");'), []);
	assert.deepEqual(check('features/photos/model.ts', 'import { load } from "#lib/composition/photos"'), []);
});

test('checks expressions inside a Svelte template without treating visible text as source', () => {
	const check = (source) => inspectModule(source, 'lib/components/Card.svelte', 'apps/web/src');
	for (const example of [
		'<button onclick={() => fetch("/api")}>save</button>',
		'{#if window.localStorage.enabled}<p>offline</p>{/if}',
		'{@const result = indexedDB.open("key")}<p>{result}</p>',
		'{#await import("#lib/demo/backend")}loading{/await}',
		'{#each records as row (sessionStorage[row.id])}<p>{row.name}</p>{/each}',
	])
		assert.equal(check(example).problems.length, 1, example);
	const safe = check(
		'<script>const db="fetch";</script><p title="window.localStorage">fetch()</p>{#if ok}{repo.fetch()}{/if}',
	);
	assert.deepEqual(safe.problems, []);
	assert.deepEqual(check('<button onclick={() => import("./dialog.svelte")}>dialog</button>').imports, [
		{ local: 'lib/components/dialog.svelte' },
	]);
});

test('workspace members use package exports and never pull invoice or contract logic into shared PDF code', () => {
	for (const [root, file, source] of [
		['apps/web/src', 'lib/view.ts', 'import "../../../../packages/contracts/src/auth.ts"'],
		['packages/invoice-pdf/src', 'render.ts', 'import "../../pdf/src/units.ts"'],
		['packages/pdf/src', 'fonts.ts', 'export {something} from "@clinks/domain/invoices"'],
		['packages/contract-pdf/src', 'node-assets.ts', 'import {nodeAssets} from "@clinks/invoice-pdf/node-assets"'],
		['apps/api/src', 'services/finance/send.ts', 'import("@clinks/pdf/report")'],
	])
		assert.equal(inspectModule(source, file, root).problems.length, 1, source);
	assert.deepEqual(
		inspectModule('import "../assets/font.ttf?url"', 'src.ts', 'packages/contract-pdf/src').problems,
		[],
	);
});

test('checks the runtime package graph independently of development tooling', () => {
	const graph = {
		'@clinks/sample': workspaceDependencies({
			dependencies: { '@clinks/other': 'workspace:*', zod: '1.0.0' },
			devDependencies: { '@clinks/testing': 'workspace:*' },
		}),
		'@clinks/other': workspaceDependencies({ peerDependencies: { '@clinks/sample': 'workspace:*' } }),
	};
	assert.deepEqual(graph['@clinks/sample'], ['@clinks/other']);
	assert.deepEqual(cycles(graph), [['@clinks/other', '@clinks/sample', '@clinks/other']]);
});
test('self imports such as UI utilities count as source edges and undeclared packages fail', () => {
	const project = workspaceSource('packages/ui/src');
	const problems = [];
	assert.equal(project.localPath({ external: '@clinks/ui/utils.js' }, problems), 'lib/utils.ts');
	assert.equal(
		project.localPath({ external: '@clinks/ui/components/ui/toggle' }, problems),
		'lib/components/ui/toggle/index.ts',
	);
	assert.equal(project.localPath({ external: 'svelte' }, problems), undefined);
	assert.deepEqual(problems, []);
	project.localPath({ external: '@clinks/db/testing' }, problems);
	assert.deepEqual(problems, ['undeclared workspace dependency @clinks/db']);
});

test('the demo and its example covers each keep their separate loading boundary', () => {
	const check = (file, source) => inspectModule(source, file, 'apps/web/src').problems;
	const composition = 'lib/composition/workspace.ts';
	const editorial = 'lib/demo/media/editorial.ts';
	assert.equal(check(composition, "import {createDemoBackend} from '../demo/backend.ts'").length, 1);
	assert.deepEqual(check(composition, "const load=()=>import('../demo/backend.ts')"), []);
	for (const source of [
		"import './example-playlists.ts'",
		"import { addExamples } from '#lib/demo/media/example-playlists'",
		"export * from './example-playlists.js'",
		"const examples = require('./example-playlists.ts')",
	])
		assert.equal(check(editorial, source).length, 1, source);
	assert.deepEqual(check(editorial, "import type {Example} from './example-playlists.ts'"), []);
	assert.deepEqual(check(editorial, "const load=()=>import('./example-playlists.ts')"), []);
});
