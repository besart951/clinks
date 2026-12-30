import { expect, it } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { remoteTeamMessages } from '../src/lib/data/messaging/team-messages.ts';
import { remotePhones } from '../src/lib/data/account/phones.ts';
import type { ApiRequests } from '../src/lib/data/http.ts';

function api(reply: unknown) {
	const calls: unknown[][] = [];
	const client: ApiRequests = {
		async request<T>(...args: Parameters<ApiRequests['request']>) {
			calls.push(args);
			return reply as T;
		},
	};
	return { calls, client };
}

it('keeps the phone pairing token separate from the device list and revocation ID', async () => {
	const { client, calls } = api({ token: 'pairing', devices: [], awaitingConfirmation: false });
	const phones = remotePhones(client);
	const id = newId();
	expect(await phones.link('password', '123456')).toEqual('pairing');
	expect((await phones.status()).devices).toEqual([]);
	await phones.revoke(id);
	expect(calls).toEqual([
		['POST', '/me/phones/start', { password: 'password', code: '123456' }],
		['GET', '/me/phones'],
		['POST', '/me/phones/revoke', { id }],
	]);
});

it('requests team history with a single encoded cursor and preserves message references', async () => {
	const { client, calls } = api([]);
	const chat = remoteTeamMessages(client);
	const input = { id: newId(), body: 'Review', recipientId: null, appointmentId: newId() };
	expect(await chat.list()).toEqual([]);
	await chat.list('page&channel=direct');
	await chat.send(input);
	await chat.markRead(input.id);
	expect(calls).toEqual([
		['GET', '/team/messages'],
		['GET', '/team/messages?beforeId=page%26channel%3Ddirect'],
		['POST', '/team/messages', input],
		['POST', '/team/messages/read', { readId: input.id }],
	]);
});
