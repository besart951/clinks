import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
	{
		ignores: [
			'**/node_modules/',
			'apps/mobile/.dart_tool/',
			'apps/mobile/android/',
			'apps/mobile/ios/',
			'apps/desktop/src-tauri/target/',
			'**/.svelte-kit/',
			'**/build/',
			'**/build-artifact/',
			'**/test-results/',
			'**/playwright-report/',
			'docs/',
			'packages/i18n-types/src/product-translation-key.generated.ts',
		],
	},
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
			// Hash routing builds links through navigation.ts, which resolve() does not know.
			'svelte/no-navigation-without-resolve': 'off',
			// State lives in rune classes; Map/Set/Date here are immutable values, not reactive containers.
			'svelte/prefer-svelte-reactivity': 'off',
		},
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] } },
	},
	{
		// A promise nobody waits for swallows its error, and a check like `enforceRateLimit` would no longer stop anything.
		// Where not waiting is intended, `void` says so. Only TypeScript files: checking the markup of the 600 Svelte
		// components with types takes four more minutes per run, and their logic lives in `.svelte.ts` models.
		files: ['apps/*/{src,test}/**/*.ts', 'packages/*/{src,test}/**/*.ts'],
		ignores: ['packages/i18n-types/**'], // Types only, without a tsconfig of its own.
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.svelte'],
			},
		},
		rules: {
			'@typescript-eslint/no-floating-promises': [
				'error',
				// node:test runs and awaits its tests itself.
				{ allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test', 'it', 'describe'] }] },
			],
		},
	},
);
