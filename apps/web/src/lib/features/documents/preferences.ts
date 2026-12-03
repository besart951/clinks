import type { Preferences } from '../../platform/types.ts';

/** Where the documents module keeps its per-browser choices. */
export const documentPreferencePrefix = 'clinks.workspace.documents.';
export const tenantScopedKeys = ['pinned', 'offline', 'recent'] as const;

/** Forgets the pinned, offline and recent files of the tenants someone signs out of. */
export function clearDocumentPreferences(preferences: Preferences, tenantIds: readonly string[]) {
	for (const key of tenantScopedKeys) preferences.remove(`${documentPreferencePrefix}${key}`);
	for (const tenantId of tenantIds) {
		if (!tenantId) continue;
		for (const key of tenantScopedKeys) preferences.remove(`${documentPreferencePrefix}${tenantId}.${key}`);
	}
}
