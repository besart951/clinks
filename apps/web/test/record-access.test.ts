import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { PartyId, UserId } from '@clinks/domain/ids';
import type { ApiClient } from '../src/lib/data/api-client.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { remoteRecordAccess, repeatWindow } from '../src/lib/data/record-access.ts';
import type { RequestContext } from '../src/lib/data/repository.ts';
import type { Preferences } from '../src/lib/platform/types.ts';
import { auditKey } from '../src/lib/features/activity/audit-text.ts';

type Entry = { partyId: string; file: string; openedAt: string };

function setup() {
	const stored = new Map<string, unknown>();
	const preferences: Preferences = {
		read: <T>(key: string, fallback: T) => (stored.has(key) ? (structuredClone(stored.get(key)) as T) : fallback),
		write: (key, value) => void stored.set(key, structuredClone(value)),
		remove: (key) => void stored.delete(key),
	};
	const state = { user: 'anna' as UserId, fails: null as ApiError | null };
	const sent: Entry[][] = [];
	const api = {
		request: async (_method: string, _path: string, body: { entries: Entry[] }) => {
			if (state.fails) throw state.fails;
			sent.push(body.entries);
		},
	} as unknown as ApiClient;
	const context = { actorId: () => state.user } as unknown as RequestContext;
	const settled = () => new Promise((resolve) => setTimeout(resolve));
	return { log: remoteRecordAccess(api, context, preferences), state, sent, stored, settled };
}

const [petra, karl] = ['petra', 'karl'] as PartyId[];

describe('the access log of a device', () => {
	it('reports an opened file once per half hour', async () => {
		const { log, sent, settled } = setup();
		const realNow = Date.now;
		try {
			let now = Date.parse('2026-12-10T22:00:00Z');
			Date.now = () => now;
			log.opened(petra, 'patient');
			log.opened(petra, 'patient');
			log.opened(karl, 'client');
			await settled();
			assert.deepEqual(
				sent.flat().map(({ partyId, file }) => [partyId, file]),
				[
					['petra', 'patient'],
					['karl', 'client'],
				],
			);
			assert.equal(sent.flat()[0].openedAt, '2026-12-10T22:00:00.000Z');
			now += repeatWindow;
			log.opened(petra, 'patient');
			await settled();
			assert.equal(sent.flat().length, 3);
		} finally {
			Date.now = realNow;
		}
	});

	it('keeps openings while offline, per person, and sends them with the next one', async () => {
		const { log, state, sent, stored, settled } = setup();
		state.fails = new ApiError('offline', 'offline');
		log.opened(petra, 'patient');
		await settled();
		assert.equal(sent.length, 0);
		assert.equal((stored.get('clinks.recordAccess.pending.anna') as Entry[]).length, 1);
		// Someone else on the device does not send her openings under their name.
		state.fails = null;
		state.user = 'beat' as UserId;
		log.opened(karl, 'client');
		await settled();
		assert.deepEqual(
			sent.flat().map((entry) => entry.partyId),
			['karl'],
		);
		// Back online as herself: the waiting opening goes out with the new one, with the time it happened.
		state.user = 'anna' as UserId;
		log.opened(karl, 'client');
		await settled();
		assert.deepEqual(
			sent[1].map((entry) => entry.partyId),
			['petra', 'karl'],
		);
		assert.deepEqual(stored.get('clinks.recordAccess.pending.anna'), []);
	});

	it('drops what the API refuses instead of trying forever', async () => {
		const { log, state, stored, settled } = setup();
		state.fails = new ApiError('forbidden', 'no');
		log.opened(petra, 'patient');
		await settled();
		assert.equal(stored.has('clinks.recordAccess.pending.anna'), false);
	});

	it('has its own line in the activity log', () => {
		assert.equal(auditKey({ action: 'spitex.reserve.claim' }), 'ui.ws.audit.spitex.reserve.claim');
		assert.equal(auditKey({ action: 'spitex.windows.updated' }), 'ui.ws.audit.spitex.windows.updated');
		assert.equal(auditKey({ action: 'party.opened' }), 'ui.ws.audit.party.opened');
		assert.equal(auditKey({ action: 'tenant.two_factor_required' }), 'ui.ws.audit.tenant.two_factor_required');
	});
});
