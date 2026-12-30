import { FormSubmission } from '../src/lib/state/form-submission.svelte.ts';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/data/api-error.ts';
import { workspaceActions, type Notifications } from '../src/lib/state/actions.ts';
import { PageShortcuts } from '../src/lib/state/page-shortcuts.svelte.ts';

function actions() {
	const notify = { success: vi.fn<Notifications['success']>(), error: vi.fn() };
	return { ...workspaceActions((key) => key, notify), notify };
}

describe('feedback for workspace changes', () => {
	it('keeps field errors on the sheet and reports unexpected failures without details', async () => {
		const { run, fieldErrors, notify } = actions();
		const expected = new ApiError('validation', 'Invalid', { date: 'Date' });
		const show = vi.fn();
		expect(
			await run(
				async () => {
					throw expected;
				},
				{ onError: show },
			),
		).toBeNull();
		expect(show).toHaveBeenCalledExactlyOnceWith('Invalid');
		expect(fieldErrors(expected)).toEqual({ date: 'Date' });
		expect(notify.error).not.toHaveBeenCalled();
		expect(
			await run(async () => {
				throw new Error('details');
			}),
		).toBeNull();
		expect(notify.error).toHaveBeenCalledExactlyOnceWith('error.internal');
	});
	it('undo reads the current revision and restores only the edited fields', async () => {
		const { patch, notify } = actions();
		let row = { id: 'one', name: 'Original', notes: 'First', revision: 7 };
		const update = vi.fn(async (id: string, revision: number, changes: Partial<typeof row>) => {
			row = { ...row, ...changes, id, revision: revision + 1 };
			return row;
		});
		await patch({ get: async () => row, update }, row, { name: 'Second' }, 'Name');
		row = { ...row, notes: 'Other edit', revision: 9 };
		await notify.success.mock.calls[0][1]!.action!.onClick();
		expect(update).toHaveBeenLastCalledWith('one', 9, { name: 'Original' });
		expect(row).toMatchObject({ name: 'Original', notes: 'Other edit', revision: 10 });
	});
});

it('out-of-order teardown does not unregister shortcuts of a newer page', () => {
	const keys = new PageShortcuts();
	const old = keys.registerNewAction(() => {});
	const action = vi.fn();
	const current = keys.registerNewAction(action);
	const oldKeys = keys.registerPageKeys({ handle: () => true, help: () => [] });
	const page = { handle: () => false, help: () => [] };
	const currentKeys = keys.registerPageKeys(page);
	old();
	oldKeys();
	keys.newAction?.();
	expect(action).toHaveBeenCalledOnce();
	expect(keys.pageKeys).toBe(page);
	current();
	currentKeys();
	expect(keys.pageKeys).toBeNull();
	expect(keys.newAction).toBeNull();
});

describe('form submissions', () => {
	it('keeps the pending action in charge until it resolves and rejects double submissions', async () => {
		const feedback = actions();
		const form = new FormSubmission(feedback);
		const pending = Promise.withResolvers<void>();
		const save = form.complete(() => pending.promise, 'saved');
		const other = vi.fn();
		expect(await form.attempt(other)).toBeNull();
		expect(other).not.toHaveBeenCalled();
		expect(form.busy).toBe(true);
		pending.resolve();
		expect(await save).toBe(true);
		expect(form.busy).toBe(false);
		expect(feedback.notify.success).toHaveBeenCalledExactlyOnceWith('saved');
	});
	it('leaves inline errors with the form while a general failure reaches notifications', async () => {
		const feedback = actions();
		const form = new FormSubmission(feedback);
		const error = new ApiError('validation', 'Invalid', { name: 'Required' });
		expect(
			await form.complete(async () => {
				throw error;
			}, 'saved'),
		).toBe(false);
		expect(form.fields).toEqual({ name: 'Required' });
		expect(feedback.notify.error).not.toHaveBeenCalled();
		expect(
			await form.attempt(async () => {
				throw new Error('network');
			}),
		).toBeNull();
		expect(feedback.notify.error).toHaveBeenCalledExactlyOnceWith('error.internal');
		expect(form.fields).toEqual({});
		expect(await form.attempt(async () => ({ id: 'a' }))).toEqual({ id: 'a' });
	});
});

describe('undo ownership', () => {
	it('compares the saved value and leaves a later edit to the same field untouched', async () => {
		const { patch, notify } = actions();
		let row = { id: 'one', revision: 1, phone: '100', note: 'Start' };
		const update = vi.fn(
			async (_id: string, revision: number, changes: Partial<typeof row>) =>
				(row = { ...row, ...changes, revision: revision + 1 }),
		);
		await patch({ get: async () => row, update }, row, { phone: '200', note: 'Update' }, 'Telefon');
		row = { ...row, revision: 3, phone: '300' };
		await notify.success.mock.calls[0][1]!.action!.onClick();
		expect(update).toHaveBeenCalledOnce();
		expect(row).toEqual({ id: 'one', revision: 3, phone: '300', note: 'Update' });
		expect(notify.error).toHaveBeenCalledExactlyOnceWith('error.conflict');
	});

	it('uses the acknowledged response even when the server normalized a field', async () => {
		const { patch, notify } = actions();
		let row = { id: 'one', revision: 1, phone: '100', tags: ['blue'] };
		const update = vi.fn(
			async (_id: string, revision: number, changes: Partial<typeof row>) =>
				(row = { ...row, ...changes, phone: changes.phone?.trim() ?? row.phone, revision: revision + 1 }),
		);
		await patch({ get: async () => structuredClone(row), update }, row, { phone: ' 200 ', tags: ['blue'] }, 'Telefon');
		row = { ...row, revision: 3, tags: ['green'] };
		await notify.success.mock.calls[0][1]!.action!.onClick();
		expect(row).toEqual({ id: 'one', revision: 4, phone: '100', tags: ['green'] });
	});

	it('invalidates old undo actions including after returning to the original tenant', async () => {
		let scope = 1;
		const { notify } = actions();
		const { run } = workspaceActions(
			(key) => key,
			notify,
			() => scope,
		);
		const undo = vi.fn(async () => true);
		await run(async () => true, { success: 'saved', undo });
		scope += 2;
		await notify.success.mock.calls[0][1]!.action!.onClick();
		expect(undo).not.toHaveBeenCalled();
		expect(notify.error).toHaveBeenCalledExactlyOnceWith('error.unauthorized');
	});

	it('stops between the undo read and update if the tenant changes during the read', async () => {
		let scope = 1;
		const { notify } = actions();
		const { patch } = workspaceActions(
			(key) => key,
			notify,
			() => scope,
		);
		const row = { id: 'one', revision: 1, phone: '100' };
		const saved = { ...row, revision: 2, phone: '200' };
		const update = vi.fn(async () => saved);
		await patch(
			{
				get: async () => {
					scope++;
					return saved;
				},
				update,
			},
			row,
			{ phone: '200' },
			'Telefon',
		);
		await notify.success.mock.calls[0][1]!.action!.onClick();
		expect(update).toHaveBeenCalledOnce();
		expect(notify.error).toHaveBeenCalledExactlyOnceWith('error.unauthorized');
	});
});
