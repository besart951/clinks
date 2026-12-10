import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

const party = (id: string, name: string) => ({
	op: 'PUT',
	table: 'parties',
	id,
	data: { kind: 'person', display_name: name, notes: '' },
});

it('logs who opened a file with health data, once per half hour, and only for who may read it', async () => {
	const admin = await api.administrator('access-admin@example.ch', 'Akten AG');
	const other = await api.administrator('access-other@example.ch', 'Fremd AG');
	const [patient, foreign] = [uuid(), uuid()];
	const write = (who: typeof admin, ops: unknown[]) =>
		who.browser.call('POST', '/sync/write', { token: who.token, body: { ops } });
	assert.equal((await write(admin, [party(patient, 'Petra Patientin')])).status, 200);
	assert.equal((await write(other, [party(foreign, 'Fritz Fremd')])).status, 200);

	const opened = (who: { browser: typeof admin.browser; token: string }, entries: unknown[]) =>
		who.browser.call('POST', '/parties/opened', { token: who.token, body: { entries } });
	/** Moves the clock past the half hour and renews the administrator's token, which lasts a quarter of one. */
	const halfAnHourLater = async () => {
		api.clock.offset += 31 * 60_000;
		admin.token = (await admin.browser.call('POST', '/auth/refresh', {})).body.accessToken;
	};
	const log = () =>
		api.owner
			.selectFrom('audit')
			.select(['actorId', 'target', 'meta', 'tenantId'])
			.where('action', '=', 'party.opened')
			.orderBy('createdAt')
			.execute();
	const now = () => new Date(Date.now() + api.clock.offset);

	// Opening a file leaves one entry with the person, the file and the time.
	const at = now().toISOString();
	const first = await opened(admin, [{ partyId: patient, file: 'patient', openedAt: at }]);
	assert.equal(first.status, 200);
	assert.deepEqual(first.body, { recorded: 1 });
	const [entry] = await log();
	assert.equal(entry.tenantId, admin.tenantId);
	assert.equal(entry.target, patient);
	assert.deepEqual(entry.meta, { file: 'patient', openedAt: at });

	// Returning to it within half an hour adds nothing; later it does.
	assert.deepEqual((await opened(admin, [{ partyId: patient, file: 'patient', openedAt: at }])).body, { recorded: 0 });
	await halfAnHourLater();
	// A file of another tenant leaves no entry, and neither tells whether it exists.
	const later = await opened(admin, [
		{ partyId: patient, file: 'patient', openedAt: now().toISOString() },
		{ partyId: foreign, file: 'patient', openedAt: now().toISOString() },
	]);
	assert.deepEqual(later.body, { recorded: 1 });
	assert.equal((await log()).length, 2);

	// An opening that happened offline keeps its own time; one from the future gets the time it arrived.
	const offline = new Date(now().getTime() - 3 * 60 * 60_000).toISOString();
	await halfAnHourLater();
	await opened(admin, [{ partyId: patient, file: 'client', openedAt: offline }]);
	await halfAnHourLater();
	await opened(admin, [{ partyId: patient, file: 'patient', openedAt: '2099-01-01T00:00:00.000Z' }]);
	const entries = await log();
	assert.equal((entries[2].meta as { openedAt: string }).openedAt, offline);
	assert.ok((entries[3].meta as { openedAt: string }).openedAt <= now().toISOString());

	// Who may not read patient files cannot have opened one.
	const reader = await api.member(admin, 'access-reader@example.ch', ['contacts.read']);
	const refused = await opened(reader, [{ partyId: patient, file: 'patient', openedAt: at }]);
	assert.equal(refused.status, 403);
	assert.equal((await opened(admin, [])).status, 400);
	assert.equal((await log()).length, 4);
});
