/// <reference types="vitest/config" />
import adapter from '@sveltejs/adapter-static';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import { clientChunks, staticBuild } from './static-build.ts';

const artifact = process.env.WORKSPACE_ARTIFACT === '1';

const demoFolder = '/src/lib/demo/';

/**
 * The demo backend lives in `src/lib/demo` and is only ever loaded with `import()` (`composition/workspace.ts`), so a build
 * for the API ships none of it. The build fails when code outside that folder imports it statically.
 */
function demoStaysLazy(): Plugin {
	return {
		name: 'clinks-demo-stays-lazy',
		apply: 'build',
		buildEnd() {
			for (const id of this.getModuleIds()) {
				if (id.includes(demoFolder) || !id.includes('/apps/web/src/')) continue;
				const demo = this.getModuleInfo(id)?.importedIds.find((imported) => imported.includes(demoFolder));
				if (demo) this.error(`${id} imports the demo backend statically (${demo}); load it with import().`);
			}
		},
	};
}

type CspConfig = NonNullable<NonNullable<Parameters<typeof sveltekit>[0]>['csp']>;
type CspSource = NonNullable<NonNullable<CspConfig['directives']>['connect-src']>[number];

/** API, sync and collaboration servers of this build, each also as WebSocket origin. */
function backendOrigins(): CspSource[] {
	const urls = [process.env.VITE_API_URL, process.env.VITE_POWERSYNC_URL, process.env.VITE_COLLAB_URL];
	return urls
		.filter((url): url is string => Boolean(url))
		.flatMap((url) => {
			const origin = new URL(url).origin;
			return [origin, origin.replace(/^http/, 'ws')] as CspSource[];
		});
}

/**
 * Content Security Policy as a <meta> tag with hashes for SvelteKit's inline start script. `https:` stays in
 * connect-src because uploads go straight to signed bucket URLs, and tenants choose their own bucket hosts.
 * frame-ancestors cannot be set by <meta>; Caddy sends it as a header. VITE_CSP_CONNECT adds local origins
 * (such as the RustFS of `pnpm dev:services`) for tests.
 */
const csp: CspConfig = {
	mode: 'hash',
	directives: {
		'default-src': ['self'],
		'script-src': ['self', 'wasm-unsafe-eval'],
		'worker-src': ['self', 'blob:'],
		'media-src': [
			'self',
			'blob:',
			...(process.env.VITE_API_URL ? [new URL(process.env.VITE_API_URL).origin as CspSource] : []),
		],
		'style-src': ['self', 'unsafe-inline'],
		'img-src': ['self', 'data:', 'blob:', 'https:'],
		'font-src': ['self', 'data:'],
		'frame-src': ['self', 'data:', 'blob:'],
		'connect-src': [
			'self',
			'https:',
			'wss:',
			...backendOrigins(),
			...((process.env.VITE_CSP_CONNECT?.split(/\s+/).filter(Boolean) ?? []) as CspSource[]),
		],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self'],
	},
};

export default defineConfig((env) => {
	const { pages, register, pollInterval, standalone } = staticBuild(env, artifact);
	// Static SPA with hash routing: runs from any file host, as a single HTML file, and inside Tauri.
	const kit = sveltekit({
		adapter: adapter({ pages, fallback: '200.html' }),
		router: { type: 'hash' },
		serviceWorker: { register },
		output: { bundleStrategy: artifact ? 'inline' : 'split' },
		version: { pollInterval },
		// The artifact host wraps the page in its own frame and policy.
		csp: artifact ? undefined : csp,
	});
	return {
		define: { 'import.meta.env.STANDALONE': standalone },
		plugins: [demoStaysLazy(), tailwindcss(), kit],
		// PowerSync runs SQLite (WASM) in workers; Vite must not pre-bundle it.
		optimizeDeps: { exclude: ['@powersync/web', '@journeyapps/wa-sqlite'] },
		// Keep the inline artifact, workers and server build independent of browser chunking.
		environments: artifact
			? undefined
			: { client: { build: { rolldownOptions: { output: { codeSplitting: clientChunks } } } } },
		worker: { format: 'es' },
		preview: {
			proxy: process.env.VITE_API_URL
				? {
						'/embed/api/public/booking/': {
							target: process.env.VITE_API_URL,
							changeOrigin: true,
							rewrite: (path) => path.slice('/embed/api'.length),
							configure(proxy) {
								proxy.on('proxyReq', (req) => {
									req.removeHeader('Cookie');
									req.removeHeader('Authorization');
								});
							},
						},
					}
				: undefined,
		},
		server: { port: 5176, fs: { allow: ['../..'] } },
		// The single-file artifact carries its fonts as data URIs.
		build: { assetsInlineLimit: artifact ? 10_000_000 : 4096 },
		test: { include: ['test/*.test.ts'], environment: 'node' },
	};
});
