import { type StorageTarget, type StorageInventory, type LibrarySettings } from '@clinks/contracts/media-settings';
import { type MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';

export interface MediaSettingsRepository {
	storage(scope: MediaScope, change?: { target: StorageTarget; id?: string }): Promise<StorageInventory>;
	get(scope: MediaScope): Promise<LibrarySettings>;
	save(scope: MediaScope, input: LibrarySettings): Promise<LibrarySettings>;
}

export function remoteMediaSettings(api: ApiClient): MediaSettingsRepository {
	return {
		storage: (scope, change) =>
			api.request(
				change?.id ? 'POST' : change ? 'PUT' : 'GET',
				'/media/' + scope + '/storage' + (change?.id ? '/copies' : ''),
				change,
			),
		get: (scope) => api.request('GET', '/media/' + scope + '/settings'),
		save: (scope, input) => api.request('PUT', '/media/' + scope + '/settings', input),
	};
}
