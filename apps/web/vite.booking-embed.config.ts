import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
	plugins: [
		svelte({ configFile: false }),
		tailwindcss(),
		{
			name: 'assert-public-booking-bundle',
			generateBundle(_, bundle) {
				for (const entry of Object.values(bundle)) {
					if (entry.type !== 'chunk') continue;
					for (const moduleId of Object.keys(entry.modules)) {
						if (
							/@powersync\/|\/workspace\.svelte|\/data\/(auth|session|mock|booking-demo|public-booking-demo)|\/routes\/|\/kit\/src\/runtime\/client\//.test(
								moduleId,
							)
						) {
							this.error('Private module reached the embedded booking page: ' + moduleId);
						}
					}
				}
			},
		},
	],
	publicDir: false,
	build: {
		outDir: 'build',
		emptyOutDir: false,
		assetsDir: 'embed/assets',
		rolldownOptions: { input: 'embed/book/index.html' },
	},
});
