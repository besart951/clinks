import { expect, it, vi } from 'vitest';
import type { BookingInboxItem } from '@clinks/contracts/booking-admin';
import { BookingPractice } from '../src/lib/features/booking/practice.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { demoBookingAdmin } from '../src/lib/demo/booking/admin.ts';
import { DemoBookingStore } from '../src/lib/demo/booking/state.ts';
import { reportSource } from './support/report.ts';

function practice() {
	const { env, source } = reportSource();
	env.as('besi@stille.ch', 'Stille Physio');
	const booking = demoBookingAdmin(env.db, env.context, new DemoBookingStore(env.storage), () => []);
	const session = { ...source.session, scopeVersion: 0 };
	const notify = { success: vi.fn(), error: vi.fn() };
	const model = new BookingPractice({ ...workspaceActions((k) => k, notify), notify, session, booking });
	return { booking, model, session, notify };
}
it('drops patient names and staff schedules immediately when management access ends', async () => {
	const { booking, model, session } = practice();
	await model.load();
	expect(model.inbox.length).toBeGreaterThan(0);
	expect(model.settings).toBeTruthy();
	const reply = Promise.withResolvers<BookingInboxItem[]>();
	vi.spyOn(booking, 'inbox').mockReturnValueOnce(reply.promise);
	const old = model.inbox;
	const pending = model.load();
	session.can = (p) => p === 'calendar.write';
	expect(model.inbox).toEqual([]);
	expect(model.settings).toBeNull();
	reply.resolve(old);
	await pending;
	expect(model.inbox).toEqual([]);
	expect(model.staff).toEqual([]);
	const rules = vi.spyOn(booking, 'rules');
	await model.load();
	expect(rules).toHaveBeenCalledWith('me');
	expect(model.inbox).toEqual([]);
});
it('ignores delayed completion and never refreshes the new workspace for an earlier save', async () => {
	const { model, session, booking, notify } = practice();
	await model.load();
	const reload = vi.spyOn(booking, 'settings');
	const gate = Promise.withResolvers<void>();
	const action = vi.spyOn(booking, 'saveRules').mockImplementation(() => gate.promise);
	const first = model.saveRules(model.rules);
	expect(await model.saveRules(model.rules)).toBe(false);
	session.scopeVersion++;
	gate.resolve();
	expect(await first).toBe(false);
	expect(action).toHaveBeenCalledOnce();
	expect(notify.success).not.toHaveBeenCalled();
	expect(reload).not.toHaveBeenCalled();
	expect(model.inbox).toEqual([]);
});
it('denies all reads when the physio module goes away', async () => {
	const { model, session, booking } = practice();
	session.hasModule = () => false;
	const queries = vi.spyOn(booking, 'rules');
	await model.load();
	expect(queries).not.toHaveBeenCalled();
	expect(model.settings).toBeNull();
});

it('keeps one submission pending until the saved schedule is reloaded', async () => {
	const { model, booking } = practice();
	await model.load();
	const original = model.rules;
	const reload = Promise.withResolvers<typeof original>();
	const started = Promise.withResolvers<void>();
	vi.spyOn(booking, 'rules').mockImplementationOnce(() => {
		started.resolve();
		return reload.promise;
	});
	const save = vi.spyOn(booking, 'saveRules').mockResolvedValue(undefined);
	const first = model.saveRules(original);
	await started.promise;
	expect(model.busy).toBe(true);
	expect(await model.saveRules(original)).toBe(false);
	expect(save).toHaveBeenCalledOnce();
	reload.resolve(original);
	expect(await first).toBe(true);
	expect(model.busy).toBe(false);
});

it('advances only the saved revision when publishing without refreshing an open editor', async () => {
	const { model, booking } = practice();
	await model.load();
	const { enabled, revision, slug } = model.settings!;
	const rules = model.rules;
	const reload = vi.spyOn(booking, 'inbox');
	expect(await model.setEnabled(!enabled)).toBe(true);
	expect(model.settings).toMatchObject({ enabled: !enabled, revision: revision + 1, slug });
	expect(reload).not.toHaveBeenCalled();
	expect(model.rules).toBe(rules);
});

it('updates the booking link from the write response without reloading unrelated inbox and schedule data', async () => {
	const { model, booking } = practice();
	await model.load();
	const before = model.rules;
	const settings = model.settings!;
	const read = vi.spyOn(booking, 'inbox').mockRejectedValue(new Error('offline'));
	const { publicToken, ...input } = settings;
	expect(
		await model.saveSettings({ ...input, slug: 'new-location', notifyEmails: ['Ada@example.ch', 'ada@EXAMPLE.ch'] }),
	).toBe(true);
	expect(read).not.toHaveBeenCalled();
	expect(model.settings).toMatchObject({
		slug: 'new-location',
		publicToken,
		revision: settings.revision + 1,
		notifyEmails: ['ada@example.ch'],
	});
	expect(model.rules).toBe(before);
	expect(model.error).toBe('');
});

it('preserves a pending draft on publication and accepts normalised values after a full save', async () => {
	const { model } = practice();
	await model.load();
	const draft = model.draft!;
	const { revision, enabled } = draft.form;
	draft.slug = 'practices';
	draft.form.notifyEmails = ['Ada@example.ch', 'ada@EXAMPLE.ch'];
	await model.setEnabled(!enabled);
	expect(model.draft).toBe(draft);
	expect(model.settings!.slug).not.toBe(draft.slug);
	expect(draft.form.revision).toBe(revision + 1);
	expect(await model.saveSettings(draft.input())).toBe(true);
	expect(model.draft!.input()).toMatchObject({
		slug: 'practices',
		enabled: !enabled,
		revision: revision + 2,
		notifyEmails: ['ada@example.ch'],
	});
});
it('keeps pending settings when a different tab saves a schedule in the same workspace only', async () => {
	const { model, session, booking } = practice();
	await model.load();
	const draft = model.draft!;
	draft.slug = 'praxis-ungespeichert';
	draft.form.introText = 'Entwurf';
	vi.spyOn(booking, 'saveRules').mockResolvedValueOnce(undefined);
	expect(await model.saveRules(model.rules)).toBe(true);
	expect(model.draft).toBe(draft);
	expect(model.settings!.slug).not.toBe(draft.slug);
	session.scopeVersion++;
	await model.load();
	expect(model.draft).not.toBe(draft);
	expect(model.draft!.form.introText).not.toBe('Entwurf');
});
it('reverts only the publication flag on a failed write and ignores overlapping changes', async () => {
	const { model, booking } = practice();
	await model.load();
	const draft = model.draft!;
	const { enabled, revision } = draft.form;
	draft.slug = 'e';
	expect(draft.slugError).toBe(true);
	const saving = Promise.withResolvers<Awaited<ReturnType<typeof booking.saveSettings>>>();
	const request = vi.spyOn(booking, 'saveSettings').mockReturnValueOnce(saving.promise);
	const command = model.setEnabled(!enabled);
	expect(draft.form.enabled).toBe(!enabled);
	expect(await model.setEnabled(enabled)).toBe(false);
	expect(request).toHaveBeenCalledOnce();
	expect(draft.form.enabled).toBe(!enabled);
	saving.reject(new Error('offline'));
	expect(await command).toBe(false);
	expect(model.draft!.form).toMatchObject({ enabled, revision });
	expect(model.draft!.slug).toBe('e');
});
