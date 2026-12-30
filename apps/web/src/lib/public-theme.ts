import { ThemeController } from './state/theme.svelte.ts';
import { browserStorage, StoragePreferences } from './platform/web-storage.ts';

/** The embedded booking form follows the OS without accessing third-party storage. */
export function applyPublicTheme(mode: 'page' | 'embedded') {
	const storage = mode === 'page' ? browserStorage() : null;
	return new ThemeController(new StoragePreferences(storage)).initialize();
}
