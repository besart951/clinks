import type { StorageCheck, StorageSettingsInput, StorageSettingsView } from '@clinks/domain/storage';
import type { StorageOperations } from '../account.ts';
import type { AccountConnection } from './connection.ts';

export function remoteStorage(client: AccountConnection['client']): StorageOperations {
	return {
		/** Storage settings and the secret live only on the server; nothing of them is cached in the browser. */
		storageSettings() {
			return client.request<StorageSettingsView | null>('GET', '/tenant/storage');
		},
		saveStorageSettings(input: StorageSettingsInput) {
			return client.request<StorageSettingsView | null>('POST', '/tenant/storage', input);
		},
		testStorageConnection() {
			return client.request<StorageCheck>('POST', '/tenant/storage/test');
		},
	};
}
