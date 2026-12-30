import type { MessageInput, TeamMessage } from '@clinks/contracts/messaging/messages';
import type { ApiRequests } from '../http.ts';

export interface TeamMessages {
	list(beforeId?: string): Promise<TeamMessage[]>;
	send(input: MessageInput): Promise<void>;
	markRead(readId: string): Promise<void>;
}

export function remoteTeamMessages(client: ApiRequests): TeamMessages {
	const path = '/team/messages';
	return {
		list(beforeId) {
			const page = beforeId ? '?' + new URLSearchParams({ beforeId }) : '';
			return client.request<TeamMessage[]>('GET', path + page);
		},
		async send(input) {
			await client.request('POST', path, input);
		},
		async markRead(readId) {
			await client.request('POST', path + '/read', { readId });
		},
	};
}
