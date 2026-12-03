import { type LibrarySettings } from '@clinks/contracts/media-settings';
import { type MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';

export interface MediaSettingsRepository {
	get(scope: MediaScope): Promise<LibrarySettings>;
	save(scope: MediaScope, input: LibrarySettings): Promise<LibrarySettings>;
}

export function remoteMediaSettings(api: ApiClient): MediaSettingsRepository {
	return {
		get: (scope) => api.request('GET', '/media/' + scope + '/settings'),
		save: (scope, input) => api.request('PUT', '/media/' + scope + '/settings', input),
	};
}
