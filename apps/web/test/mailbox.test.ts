import { describe, expect, it, vi } from 'vitest';
import { MailboxModel } from '../src/lib/features/mail/mailbox.svelte.ts';
import { workspaceActions, type Notifications } from '../src/lib/state/actions.ts';
import { setup, localize } from './support/demo.ts';

function inbox() {
	const { db, api, context, as } = setup();
	const user = as('besi@stille.ch', 'Stille Physio');
	const session = { user, tenantId: context.tenantId(), scopeVersion: 1, can: context.can, hasModule: context.booked };
	const notify = { success: vi.fn<Notifications['success']>(), error: vi.fn() };
	const model = new MailboxModel({
		...workspaceActions(localize, notify, () => session.scopeVersion),
		api,
		session,
		changes: db,
		i18n: { dateTime: (value) => String(value) },
	});
	const messages = db.table('mails').filter((m) => m.tenantId === session.tenantId && m.folder === 'inbox');
	model.resource.data = { mails: messages, contacts: [], templates: [] };
	const undo = () => notify.success.mock.calls.at(-1)![1]!.action!.onClick();
	return { model, api: api.mails, session, notify, undo, messages };
}
describe('mailbox commands', () => {
	it('checks every mail before undo and leaves all destinations intact after a later move', async () => {
		const {
			model,
			api,
			notify,
			undo,
			messages: [a, b],
		} = inbox();
		await model.moveTo([a, b], 'archive');
		const changed = await api.get(b.id);
		await api.update(changed.id, changed.revision, { folder: 'sent' });
		await undo();
		expect((await api.get(a.id)).folder).toBe('archive');
		expect((await api.get(b.id)).folder).toBe('sent');
		expect(notify.error).toHaveBeenCalledWith(localize('error.conflict'));
	});

	it('keeps an unrelated edit when undoing a snooze, normalizing an absent end to null', async () => {
		const {
			model,
			api,
			undo,
			messages: [a],
		} = inbox();
		await model.snooze([a], new Date('2032-01-01T09:00:00Z'));
		const changed = await api.get(a.id);
		await api.update(changed.id, changed.revision, { starred: !a.starred });
		await undo();
		expect(await api.get(a.id)).toMatchObject({ snoozedUntil: null, starred: !a.starred });
	});

	it('rejects a second write after leaving and returning to the same tenant', async () => {
		const {
			model,
			api,
			session,
			notify,
			messages: [a, b],
		} = inbox();
		const update = api.update.bind(api);
		const spy = vi.spyOn(api, 'update').mockImplementationOnce(async (...params) => {
			const saved = await update(...params);
			session.scopeVersion++;
			return saved;
		});
		await model.moveTo([a, b], 'archive');
		expect(spy).toHaveBeenCalledTimes(1);
		expect(notify.error).toHaveBeenCalledWith(localize('error.unauthorized'));
	});

	it('never applies a queued action to another workspace after waiting for the read receipt', async () => {
		const {
			model,
			api,
			session,
			notify,
			messages: [a],
		} = inbox();
		const done = Promise.withResolvers<void>();
		const update = api.update.bind(api);
		const spy = vi.spyOn(api, 'update').mockImplementationOnce(async (...args) => {
			await done.promise;
			return update(...args);
		});
		const reading = model.select(a);
		const count = spy.mock.calls.length;
		expect(count).toBeGreaterThan(0);
		const move = model.moveTo([a], 'archive');
		session.scopeVersion++;
		done.resolve();
		await Promise.all([reading, move]);
		expect(spy).toHaveBeenCalledTimes(count);
		expect(notify.error).toHaveBeenCalledWith(localize('error.unauthorized'));
	});
});
