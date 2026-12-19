import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { Appointment } from '@clinks/domain/appointments';
import type { AppointmentId, TenantId } from '@clinks/domain/ids';
import { TimeEdits, type AppointmentTimes } from '../src/lib/features/calendar/retime.ts';

const start = '2026-11-23T07:30:00.000Z';
const end = '2026-11-23T08:00:00.000Z';
const initial: Appointment = {
	id: 'visit' as AppointmentId,
	tenantId: 'practice' as TenantId,
	revision: 7,
	start,
	end,
	updatedAt: start,
	createdAt: start,
	title: 'Einsatz',
	kind: 'spitex',
	status: 'planned',
	partyId: null,
	assigneeId: null,
	location: '',
	notes: '',
	seriesId: null,
	service: null,
	arrivalWindow: null,
	billedInvoiceId: null,
};
const drag = { start, end: '2026-11-23T09:30:00.000Z' };
const key = { ...drag, start: '2026-11-23T07:15:00.000Z' };

function editor() {
	const writes: { row: Appointment; times: AppointmentTimes; resolve: (confirmed: Appointment | null) => void }[] = [];
	const state = { row: initial, reloads: 0 };
	const edits = new TimeEdits({
		save: (row, times) => {
			const { promise, resolve } = Promise.withResolvers<Appointment | null>();
			writes.push({ row, times, resolve });
			return promise;
		},
		patch: (apply) => {
			state.row = apply(state.row);
		},
		reload: () => {
			state.reloads++;
		},
	});
	return { state, edits, writes };
}

describe('appointment time changes', () => {
	it('uses the revision from the drag before a slow list refresh completes', async () => {
		const { edits, writes, state } = editor();
		const first = edits.resize(state.row, drag);
		assert.equal(state.row.end, drag.end);
		const confirmed = { ...initial, ...drag, revision: 8 };
		writes[0]!.resolve(confirmed);
		await first;
		const next = edits.resize(state.row, key);
		assert.deepEqual(writes[1]!.row, confirmed);
		writes[1]!.resolve({ ...confirmed, ...key, revision: 9 });
		await next;
		assert.equal(state.row.start, key.start);
		assert.equal(state.row.revision, 9);
		assert.equal(state.reloads, 0);
	});

	it('keeps the latest key visible while serialising writes for the same appointment', async () => {
		const { edits, writes, state } = editor();
		const first = edits.resize(state.row, drag);
		const next = edits.resize(state.row, key);
		assert.equal(writes.length, 1);
		const confirmed = { ...initial, ...drag, revision: 8 };
		writes[0]!.resolve(confirmed);
		await first;
		assert.equal(state.row.start, key.start);
		assert.equal(edits.display(confirmed).start, key.start);
		assert.equal(writes[1]!.row.revision, 8);
		writes[1]!.resolve({ ...confirmed, ...key, revision: 9 });
		await next;
		assert.equal(state.row.revision, 9);
		assert.deepEqual(edits.display(initial), initial);
	});

	it('drops dependent edits on a conflict and reloads once', async () => {
		const { edits, writes, state } = editor();
		const first = edits.resize(state.row, drag);
		const next = edits.resize(state.row, key);
		writes[0]!.resolve(null);
		await Promise.all([first, next]);
		assert.equal(writes.length, 1);
		assert.equal(state.reloads, 1);
		assert.deepEqual(edits.display(initial), initial);
	});

	it('does not replace a newer revision or block edits to a different visit', async () => {
		const { edits, writes, state } = editor();
		const first = edits.resize(state.row, drag);
		const other = { ...initial, id: 'other' as AppointmentId };
		const next = edits.resize(other, key);
		assert.equal(writes.length, 2);
		const newer = { ...initial, revision: 9, notes: 'Änderung im Team' };
		state.row = newer;
		writes[1]!.resolve({ ...other, ...key, revision: 8 });
		writes[0]!.resolve({ ...initial, ...drag, revision: 8 });
		await Promise.all([first, next]);
		assert.deepEqual(state.row, newer);
	});
});
