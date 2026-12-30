import { it, expect, vi } from 'vitest';
import type { MailDomainView, MailSenderView } from '@clinks/contracts/mail';
import { newId } from '@clinks/domain/ids';
import { MailSettingsModel } from '../src/lib/features/settings/mail.svelte.ts';
import { AppointmentMailModel } from '../src/lib/features/settings/appointment-mail.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { reportSource } from './support/report.ts';

function fixture() {
	const { source, env } = reportSource();
	const notify = { success: vi.fn(), error: vi.fn() };
	const session = { ...source.session, scopeVersion: 1 };
	const context = {
		...workspaceActions((key) => key, notify),
		notify,
		account: env.account,
		mailSettings: env.mailSettings,
		changes: env.db,
		session,
		demo: null,
		platform: { files: { copyText: async () => {} } },
	};
	const model = new MailSettingsModel(context);
	vi.spyOn(model.resource, 'reload').mockResolvedValue(undefined);
	return { model, session, notify, mail: env.mailSettings, appointments: new AppointmentMailModel(context) };
}
it('submits the first domain once and preserves a replacement name', async () => {
	const { model, mail } = fixture();
	const pending = Promise.withResolvers<MailDomainView>();
	const create = vi.spyOn(mail, 'addDomain').mockReturnValue(pending.promise);
	model.domain = 'praxis.ch';
	const saves = Promise.all([model.addDomain(), model.addDomain()]);
	model.domain = 'team.ch';
	pending.resolve({
		id: newId(),
		domain: 'praxis.ch',
		purpose: 'business',
		status: 'pending',
		checkedAt: null,
		records: [],
	});
	await saves;
	expect(create).toHaveBeenCalledTimes(1);
	expect(model.domain).toBe('team.ch');
});
it('adopts a new sender id while retaining later edits for the next submission', async () => {
	const { model, mail } = fixture();
	const pending = Promise.withResolvers<MailSenderView>();
	const submit = vi.spyOn(mail, 'saveSender').mockReturnValue(pending.promise);
	model.newSender('business');
	const draft = model.draft!;
	draft.address = 'info@praxis.ch';
	const saves = Promise.all([model.saveSender(), model.saveSender()]);
	const id = newId<string>();
	pending.resolve({ ...draft, id, domainId: newId(), active: true });
	draft.displayName = 'Updated';
	await saves;
	expect(submit).toHaveBeenCalledTimes(1);
	expect(model.draft).toMatchObject({ id, displayName: 'Updated' });
	await model.saveSender();
	expect(submit).toHaveBeenLastCalledWith(id, expect.objectContaining({ displayName: 'Updated' }));
	expect(model.draft).toBeNull();
});
it('does not attach an old error to a replacement sender or a new workspace', async () => {
	const { model, mail, session, notify } = fixture();
	const pending = Promise.withResolvers<MailSenderView>();
	vi.spyOn(mail, 'saveSender').mockReturnValue(pending.promise);
	model.newSender('business');
	const save = model.saveSender();
	model.newSender('newsletter');
	pending.reject(new ApiError('validation', 'Invalid', { address: 'domain' }));
	await save;
	expect(model.draftErrors).toEqual({});
	expect(model.draft?.kind).toBe('newsletter');
	const remove = vi.spyOn(mail, 'removeSender').mockResolvedValue();
	const previous = model.removeSender(newId());
	session.scopeVersion++;
	await previous;
	expect(remove).toHaveBeenCalledTimes(1);
	expect(notify.success).not.toHaveBeenCalled();
});
it('keeps changes made while appointment preferences are being saved dirty', async () => {
	const { appointments, mail } = fixture();
	await appointments.resource.reload();
	appointments.value.text = 'First';
	const pending = Promise.withResolvers<void>();
	const save = vi.spyOn(mail, 'saveAppointmentMail').mockReturnValue(pending.promise);
	const saves = Promise.all([appointments.save(), appointments.save()]);
	appointments.value.text = 'Later';
	pending.resolve();
	await saves;
	expect(appointments.dirty).toBe(true);
	expect(save).toHaveBeenCalledTimes(1);
	expect(save).toHaveBeenCalledWith(expect.objectContaining({ text: 'First' }));
	await appointments.save();
	expect(appointments.dirty).toBe(false);
});
it('blocks saves before a successful initial load and retries a failed request', async () => {
	const { appointments, mail } = fixture();
	const submit = vi.spyOn(mail, 'saveAppointmentMail');
	vi.spyOn(mail, 'appointmentMail').mockRejectedValueOnce(new Error('offline'));
	await appointments.save();
	expect(submit).not.toHaveBeenCalled();
	await appointments.resource.reload();
	expect(appointments.loaded).toBe(false);
	await appointments.resource.reload();
	expect(appointments.loaded).toBe(true);
});
