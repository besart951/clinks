import { it, expect, vi } from 'vitest';
import { AppointmentFormModel } from '../src/lib/features/calendar/appointment-form.svelte.ts';
import { TaskFormModel } from '../src/lib/features/planner/task-form.svelte.ts';
import { CommentThreadModel } from '../src/lib/features/collaboration/comments.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { setup } from './support/demo.ts';
import { reportSource } from './support/report.ts';

async function forms() {
	const { source, env, user } = reportSource();
	const api = env.api;
	const person = (await api.people()).find((person) => person.id !== user.id)!;
	expect(person).toBeDefined();
	const notify = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
	const workspace = {
		...source,
		...workspaceActions((key) => key, notify),
		api,
		notify,
		changes: env.db,
		network: { offline: false },
		sync: null,
		i18n: { dateTime: (value: string) => value },
	};
	const delivery = vi.spyOn(api, 'notify').mockRejectedValue(new Error('delivery failed'));
	return { workspace, env, delivery, person };
}

it('keeps a created appointment after notification failure, and coalesces repeated submit clicks', async () => {
	const { workspace, delivery, person } = await forms();
	const create = vi.spyOn(workspace.api.appointments, 'create');
	const form = new AppointmentFormModel(workspace);
	form.start(null, { title: 'Termin', kind: 'meeting', assigneeId: person.id });
	const [saved, next] = await Promise.all([form.save(), form.save()]);
	expect(next).toBeNull();
	expect(saved?.title).toBe('Termin');
	expect(saved?.id).toEqual(form.original?.id);
	expect(create).toHaveBeenCalledOnce();
	expect(delivery).toHaveBeenCalledOnce();
	expect(workspace.notify.warning).toHaveBeenCalledWith('ui.ws.notification.delivery_incomplete');
	expect(workspace.notify.error).not.toHaveBeenCalled();
	expect(form.dirty).toBe(false);
});

it('saves one task, keeps the confirmed identity and does not repeat the assignment notification for a title edit', async () => {
	const { workspace, delivery, person } = await forms();
	const create = vi.spyOn(workspace.api.tasks, 'create');
	const form = new TaskFormModel(workspace);
	form.start(null, { title: 'Anrufen', assigneeIds: [person.id] });
	const [saved, next] = await Promise.all([form.save(), form.save()]);
	expect(saved?.title).toEqual('Anrufen');
	expect(next).toBeNull();
	expect(workspace.notify.warning).toHaveBeenCalledOnce();
	form.value.title = 'Zurückrufen';
	const update = await form.save();
	expect(update?.id).toBe(saved?.id);
	expect(update?.title).toBe('Zurückrufen');
	expect(workspace.notify.success).toHaveBeenCalledWith('ui.ws.planner.saved');
	expect(delivery).toHaveBeenCalledOnce();
	expect(create).toHaveBeenCalledOnce();
});

it('clears the posted comment despite a missed mention and skips an empty retry', async () => {
	const { workspace, delivery, person } = await forms();
	const task = (await workspace.api.tasks.list())[0]!;
	const comments = new CommentThreadModel(
		workspace,
		{ kind: 'task', id: task.id },
		{ label: task.title, path: '/planner/' + task.id },
	);
	const text = '@' + person.name + ' Meldung';
	comments.draft = text;
	await comments.post([person]);
	expect(comments.draft).toBe('');
	await comments.post([person]);
	const rows = await workspace.api.commentsFor('task').list((row) => row.body === text);
	expect(rows).toHaveLength(1);
	expect(delivery).toHaveBeenCalledOnce();
	expect(workspace.notify.warning).toHaveBeenCalledOnce();
});

it('keeps field errors actionable and permits retry when the write actually failed', async () => {
	const { workspace, delivery, person } = await forms();
	const form = new TaskFormModel(workspace);
	form.start(null, { title: '', assigneeIds: [person.id] });
	expect(await form.save()).toBeNull();
	expect(form.busy).toBe(false);
	expect(form.fields.title).toBeTruthy();
	expect(delivery).not.toHaveBeenCalled();
	expect(workspace.notify.warning).not.toHaveBeenCalled();
	form.value.title = 'Erneuter Versuch';
	expect(await form.save()).toBeTruthy();
});

it('does not address another workspace or change the new form if the first write finishes after a switch', async () => {
	const { workspace, env, delivery, person } = await forms();
	const tasks = workspace.api.tasks;
	const create = tasks.create.bind(tasks);
	vi.spyOn(tasks, 'create').mockImplementationOnce(async (draft) => {
		const saved = await create(draft);
		env.as('besi@stille.ch', 'Stille Physio');
		return saved;
	});
	const form = new TaskFormModel(workspace);
	form.start(null, { title: 'Gespräch', assigneeIds: [person.id] });
	expect(await form.save()).toBeNull();
	expect(form.original).toBeNull();
	expect(delivery).not.toHaveBeenCalled();
	expect(workspace.notify.success).not.toHaveBeenCalled();
	expect(workspace.notify.warning).not.toHaveBeenCalled();
});

it.each(['account', 'tenant'])('stops a notification batch after a change of %s', async (change) => {
	const env = setup();
	const user = env.as('besi@stille.ch', 'Stille Physio');
	const people = (await env.api.people()).map(({ id }) => id).filter((id) => id !== user.id);
	expect(people.length).toBeGreaterThan(1);
	const create = env.api.notifications.create.bind(env.api.notifications);
	const sent = vi.spyOn(env.api.notifications, 'create').mockImplementationOnce(async (...args) => {
		const result = await create(...args);
		if (change === 'tenant') env.as('besi@stille.ch', 'Stille Spitex Seeland');
		else env.as('nicole.weber@stille.ch', 'Stille Physio');
		return result;
	});
	await env.api.notify(
		people,
		'system',
		{ key: 'ui.ws.notification.campaign_review', params: { target: 'Test' } },
		'/mail/campaigns',
	);
	expect(sent).toHaveBeenCalledTimes(1);
});
