import { it, expect, vi } from 'vitest';
import type { PlanDesk, PlanView } from '@clinks/contracts/media-assignments';
import type { MediaAssignmentRepository } from '../src/lib/data/media/assignments.ts';
import { RecipientPlansModel } from '../src/lib/features/media/recipient-plans.svelte.ts';

const desk: PlanDesk = {
	today: '2026-01-25',
	defaultDays: 7,
	minDays: 2,
	maxDays: 31,
	enabled: true,
	verified: true,
	addresses: ['a@example.org', 'b@example.org'],
	plans: [],
	options: [
		{ id: 'one', kind: 'video', title: 'One' },
		{ id: 'two', kind: 'playlist', title: 'Two' },
	],
};
const plan: PlanView = {
	id: 'original',
	revision: 4,
	startsOn: desk.today,
	through: '2026-01-31',
	revoked: false,
	instruction: 'Stay seated',
	position: null,
	clips: [],
	targets: desk.options,
};

function setup() {
	const session = { scopeVersion: 0 };
	const mediaAssignments = {
		desk: vi.fn<MediaAssignmentRepository['desk']>().mockResolvedValue(desk),
		invite: vi.fn<MediaAssignmentRepository['invite']>().mockResolvedValue('url'),
		save: vi.fn<MediaAssignmentRepository['save']>().mockResolvedValue(undefined),
		change: vi.fn<MediaAssignmentRepository['change']>().mockResolvedValue(undefined),
	};
	const model = new RecipientPlansModel(
		{ mediaAssignments, session, t: (key) => key, message: () => 'offline' },
		{ scope: 'physio', recipient: 'alice', version: 'one' },
	);
	return { model, session, ...mediaAssignments };
}

it('ignores a late invitation link after the selected address changes', async () => {
	const client = setup();
	client.desk.mockResolvedValue({ ...desk, verified: false });
	await client.model.refresh();
	const sending = client.model.invite();
	client.model.selectEmail(desk.addresses[1]);
	await sending;
	expect(client.invite).toHaveBeenCalledExactlyOnceWith('alice', desk.addresses[0]);
	expect(client.model.link).toBeNull();
	expect(client.model.notice).toBe('');
});
it('reuses the command for retries and assigns a new one after a draft changes', async () => {
	const { model, save } = setup();
	await model.refresh();
	model.start(plan);
	const form = model.form!;
	expect(form.through).toBe('2026-01-31');
	expect(form.instruction).toBe(plan.instruction);
	form.add('one');
	form.shift(1, -1);
	expect(form.targets.map((t) => t.id)).toEqual(['two', 'one']);
	save.mockRejectedValue(new Error());
	await Promise.all([form.submit(), form.submit()]);
	await form.submit();
	form.instruction = 'New note';
	await form.submit();
	expect(save).toHaveBeenCalledTimes(3);
	const [first, retry, changed] = save.mock.calls.map((call) => call[2]);
	expect(first.replaces).toEqual({ planId: 'original', revision: 4 });
	expect(first).toEqual(retry);
	expect(first.planId).toBe(changed.planId);
	expect(first.operationId).not.toBe(changed.operationId);
});
it('closes a confirmed assignment before retrying a failed desk reload', async () => {
	const client = setup();
	await client.model.refresh();
	client.model.start();
	const form = client.model.form!;
	client.desk.mockRejectedValueOnce(new Error());
	await form.submit();
	await vi.waitFor(() => expect(client.model.action.error).toBe('offline'));
	expect(client.model.form).toBeNull();
	await form.submit();
	await client.model.refresh();
	expect(client.save).toHaveBeenCalledOnce();
	expect(client.desk).toHaveBeenCalledTimes(3);
	expect(client.model.action.error).toBe('');
});
it('drops late desk reads and skips post-save work across sessions', async () => {
	const client = setup();
	const pending = client.model.refresh();
	client.model.dispose();
	await pending;
	expect(client.model.desk).toBeNull();
	const next = setup();
	await next.model.refresh();
	next.model.start();
	const saving = next.model.form!.submit();
	next.session.scopeVersion++;
	await saving;
	await next.model.form!.submit();
	expect(next.save).toHaveBeenCalledOnce();
	expect(next.desk).toHaveBeenCalledOnce();
});
it('confirms the revision shown and renews the operation id only after success', async () => {
	const { model, change } = setup();
	await model.refresh();
	model.edit(plan, 'extend');
	change.mockRejectedValueOnce(new Error());
	await model.confirm();
	expect(model.operation?.id).toBe(plan.id);
	await model.confirm();
	expect(model.operation).toBeNull();
	model.edit(plan, 'extend');
	await model.confirm();
	const [first, retry, next] = change.mock.calls.map((call) => call[3]);
	expect(first).toMatchObject({ through: '2026-02-01', revision: 4, action: 'extend' });
	expect(retry).toEqual(first);
	expect(next.operationId).not.toBe(first.operationId);
});
