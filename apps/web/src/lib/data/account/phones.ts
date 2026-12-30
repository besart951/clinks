import type { PhoneStatus } from '@clinks/contracts/account/phones';
import type { ApiRequests } from '../http.ts';

export interface PhoneDevices {
	link(password: string, code: string): Promise<string>;
	status(): Promise<Pick<PhoneStatus, 'devices' | 'awaitingConfirmation'>>;
	revoke(id: string): Promise<void>;
}
export function remotePhones(client: ApiRequests): PhoneDevices {
	return {
		async link(password, code) {
			return (await client.request<{ token: string }>('POST', '/me/phones/start', { password, code })).token;
		},
		status() {
			return client.request<PhoneStatus>('GET', '/me/phones');
		},
		async revoke(id) {
			await client.request('POST', '/me/phones/revoke', { id });
		},
	};
}
