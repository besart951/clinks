import assert from 'node:assert/strict';
import { describe, it, expect, vi } from 'vitest';
import type { Appointment } from '@clinks/domain/appointments';
import type { AppointmentId, TenantId, UserId } from '@clinks/domain/ids';
import { AppointmentEdits, type SchedulePatch } from '../src/lib/features/calendar/appointment-edits.ts';
import { appointmentWriter } from '../src/lib/features/calendar/appointment-writes.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';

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
	const writes: { row: Appointment; times: SchedulePatch; resolve: (confirmed: Appointment | null) => void }[] = [];
	const state = { row: initial, reloads: 0 };
	const edits = new AppointmentEdits({
		save: (row, { patch: times }) => {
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

const worker = 'worker' as UserId;
const assigned = { kind: 'assign', patch: { assigneeId: worker, start, end }, outside: false } as const;
const board = { kind: 'board', patch: { status: 'confirmed' }, column: 'Confirmed' } as const;

it('chains assignments, resizing and status changes on the confirmed revision, rolling back failed edits offline', async () => {
	const { edits, state, writes } = editor();
	const one = edits.submit(state.row, assigned);
	const two = edits.resize(state.row, drag);
	const three = edits.submit(state.row, board);
	expect(writes).toHaveLength(1);
	expect(state.row).toMatchObject({ ...drag, assigneeId: worker, status: 'confirmed' });
	const confirmed = { ...initial, ...assigned.patch, revision: 8 };
	writes[0]!.resolve(confirmed);
	await one;
	expect(writes[1]!.row).toEqual(confirmed);
	expect(edits.display(confirmed)).toMatchObject({ ...drag, assigneeId: worker, status: 'confirmed' });
	writes[1]!.resolve(null);
	await Promise.all([two, three]);
	expect(writes).toHaveLength(2);
	expect(state.row).toEqual(confirmed);
	expect(state.reloads).toBe(1);
});

it('does not mask an incoming team change or restore a stale revision over it after a conflict', async () => {
	const { edits, state, writes } = editor();
	const write = edits.submit(initial, board);
	const incoming = { ...initial, assigneeId: worker, revision: 8 };
	state.row = edits.display(incoming);
	expect(state.row).toEqual(incoming);
	writes[0]!.resolve(null);
	await write;
	expect(state.row).toEqual(incoming);
});

function schedule() {
	const state: { row: Appointment; undo: () => Promise<unknown> } = { row: initial, undo: async () => {} };
	const session = { tenantId: initial.tenantId, user: { id: worker } };
	const error = vi.fn();
	const actions = workspaceActions((key) => key, {
		success: (_, options) => {
			if (options?.action) state.undo = options.action.onClick;
		},
		error,
	});
	const update = vi.fn(async (_id: AppointmentId, revision: number, patch: SchedulePatch) => {
		return (state.row = { ...state.row, ...patch, revision: revision + 1 });
	});
	const get = vi.fn(async () => state.row);
	const save = appointmentWriter({ ...actions, session, api: { appointments: { get, update } } }, (row) => row.title);
	return { state, session, save, get, update, error };
}

it('undoes only the changed status and retains a later reassignment by a colleague', async () => {
	const { state, save, update } = schedule();
	await save(initial, board);
	state.row = { ...state.row, assigneeId: worker, revision: 9 };
	await state.undo();
	expect(update).toHaveBeenLastCalledWith(initial.id, 9, { status: 'planned' });
	expect(state.row.assigneeId).toBe(worker);
});

it('rejects undo if a colleague has since changed the same field', async () => {
	const { state, save, update, error } = schedule();
	await save(initial, board);
	state.row = { ...state.row, status: 'cancelled', revision: 9 };
	await state.undo();
	expect(error).toHaveBeenCalledWith('error.conflict');
	expect(update).toHaveBeenCalledOnce();
	expect(state.row.status).toBe('cancelled');
});

it('limits queued edits and undo to the original account and workspace', async () => {
	const { state, session, save, get, update, error } = schedule();
	await save(initial, board);
	session.tenantId = 'other' as TenantId;
	await state.undo();
	expect(error).toHaveBeenCalledWith('error.unauthorized');
	expect(get).not.toHaveBeenCalled();
	session.tenantId = initial.tenantId;
	session.user = { id: 'another' as UserId };
	await save(state.row, assigned);
	expect(update).toHaveBeenCalledOnce();
	expect(error).toHaveBeenCalledTimes(2);
});
