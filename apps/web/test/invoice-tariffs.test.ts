import type { Appointment } from '@clinks/domain/appointments';
import { physioPrices } from '@clinks/domain/billing-rates';
import type { AppointmentId, InvoiceId, PartyId, PhysioTariffSettingsId, TenantId, UserId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import { expect, it, vi } from 'vitest';
import { InvoiceEditorModel } from '../src/lib/features/finance/invoice-editor.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { setup } from './support/demo.ts';

const appointmentId = 'visit' as AppointmentId;
const partyId = 'patient' as PartyId;
const meta = {
	tenantId: 'practice' as TenantId,
	revision: 1,
	createdAt: '2026-10-02T08:00:00Z',
	updatedAt: '2026-10-02T08:00:00Z',
};
const appointment: Appointment = {
	...meta,
	title: 'Termin',
	status: 'done',
	end: '2026-10-02T09:00:00Z',
	location: '',
	notes: '',
	seriesId: null,
	arrivalWindow: null,
	billedInvoiceId: null,
	id: appointmentId,
	partyId,
	kind: 'physio',
	service: 'general',
	start: '2026-10-02T08:00:00Z',
	assigneeId: 'therapist' as UserId,
};
const catalog: PhysioTariffSettings[] = [
	{
		...meta,
		id: 'settings' as PhysioTariffSettingsId,
		gln: '',
		zsr: '',
		canton: 'BE',
		pointValues: [{ canton: 'BE', value: 1130, validFrom: '2025-01-01' }],
	},
];

function savedDraft(lines: Invoice['lines'], appointmentIds: AppointmentId[] = []): Invoice {
	return {
		id: 'draft' as InvoiceId,
		tenantId: 'practice' as TenantId,
		revision: 1,
		createdAt: '2026-10-02T08:00:00Z',
		updatedAt: '2026-10-02T08:00:00Z',
		number: '2026-01',
		kind: 'invoice',
		status: 'draft',
		partyId,
		lines,
		appointmentIds,
		issueDate: '2026-10-02',
		dueDate: '2026-11-01',
		payments: [],
		reminderLevel: 0,
		reminders: [],
		notes: '',
		serviceFrom: null,
		serviceTo: null,
		documentId: null,
		pdfSha256: null,
	};
}

function editor({
	physio = true,
	preset = false,
	saved,
}: { physio?: boolean; preset?: boolean; saved?: Invoice } = {}) {
	const { db, api } = setup();
	const tariffs = vi.spyOn(api.physioTariffSettings, 'list').mockResolvedValue(catalog);
	const invoices = vi.spyOn(api.invoices, 'list').mockResolvedValue([]);
	const prescriptions = vi.spyOn(api.prescriptions, 'list').mockResolvedValue([]);
	vi.spyOn(api.appointments, 'list').mockResolvedValue([appointment]);
	if (saved) vi.spyOn(api.invoices, 'get').mockResolvedValue(saved);
	vi.spyOn(api.employeeFacets, 'list').mockResolvedValue([]);
	vi.spyOn(api.partyLinks, 'list').mockResolvedValue([]);
	vi.spyOn(api, 'people').mockResolvedValue([]);
	const notify = { success: vi.fn(), error: vi.fn() };
	const workspace = {
		...workspaceActions(String, notify),
		notify,
		changes: db,
		i18n: { date: String },
		api,
		session: {
			tenantId: meta.tenantId,
			tenant: null,
			user: null,
			hasModule: (name: string) => name === 'finance' || (name === 'physio' && physio),
			can: (permission: string) =>
				['finance.read', 'finance.write', 'calendar.read', 'calendar.write'].includes(permission),
		},
	};
	const model = new InvoiceEditorModel(workspace, saved?.id ?? null, {
		partyId,
		appointmentId: preset ? appointmentId : null,
	});
	return { model, tariffs, invoices, prescriptions, api, notify, session: workspace.session };
}

it('offers no interim prices while a tariff is pending and imports the appointment only once', async () => {
	const { model, tariffs, invoices, prescriptions } = editor({ preset: true });
	const deferred = Promise.withResolvers<PhysioTariffSettings[]>();
	tariffs.mockReturnValueOnce(deferred.promise);
	const ready = model.resource.reload();
	expect(model.suggestions).toEqual([]);
	expect(model.appointmentIds).toEqual([]);
	expect(model.dirty).toBe(false);
	deferred.resolve(catalog);
	await ready;
	expect(model.resource.status).toBe('ready');
	expect(model.suggestions[0].line).toMatchObject({ code: '7301', unitPrice: 5425 });
	expect(model.lines).toMatchObject([{ code: '7301', unitPrice: 5425, providerId: 'therapist', date: '2026-10-02' }]);
	expect(model.physioCase?.law).toBe('KVG');
	expect(model.dirty).toBe(false);
	expect(invoices).toHaveBeenCalledOnce();
	expect(prescriptions).not.toHaveBeenCalled();

	model.setPrice(0, '61.75');
	tariffs.mockResolvedValueOnce([]);
	await model.resource.reload(true);
	expect(model.lines[0].unitPrice).toBe(6175);
	expect(model.suggestions[0].line.unitPrice).toBe(physioPrices.general);
	expect(model.dirty).toBe(true);
});

it('discards a superseded response before initialising the appointment', async () => {
	const { model, tariffs } = editor({ preset: true });
	const deferred = Promise.withResolvers<PhysioTariffSettings[]>();
	tariffs.mockResolvedValueOnce([]).mockReturnValueOnce(deferred.promise);
	const first = model.resource.reload();
	const latest = model.resource.reload(true);
	await first;
	expect(model.resource.status).toBe('loading');
	expect(model.appointmentIds).toEqual([]);
	deferred.resolve(catalog);
	await latest;
	expect(model.lines).toMatchObject([{ code: '7301', unitPrice: 5425 }]);
});

it('allows a retry after a failed tariff request without creating a fixed-price line', async () => {
	const { model, tariffs } = editor({ preset: true });
	tariffs.mockRejectedValueOnce(new Error('offline'));
	await model.resource.reload();
	expect(model.resource.status).toBe('error');
	expect(model.suggestions).toEqual([]);
	expect(model.appointmentIds).toEqual([]);
	expect(model.dirty).toBe(false);
	await model.resource.reload();
	expect(model.lines).toMatchObject([{ code: '7301', unitPrice: 5425 }]);
});

it('uses fixed prices when the practice has no catalogue', async () => {
	const { model, tariffs } = editor({ preset: true });
	tariffs.mockResolvedValueOnce([]);
	await model.resource.reload();
	expect(model.resource.status).toBe('ready');
	expect(model.lines).toMatchObject([{ unitPrice: physioPrices.general }]);
	expect(model.lines[0].code).toBeUndefined();
	expect(model.physioCase).toBeNull();
});

it('requires no tariff access for a workspace without physio', async () => {
	const { model, tariffs } = editor({ physio: false });
	await model.resource.reload();
	expect(model.resource.status).toBe('ready');
	expect(tariffs).not.toHaveBeenCalled();
	expect(model.suggestions[0].unit).toBe('hour');
});

it('preserves saved amounts even when a different price is now suggested', async () => {
	const lines: Invoice['lines'] = [{ description: 'Behandlung', quantity: 1, unitPrice: 6175, vatRate: 0 }];
	const saved = savedDraft(lines, [appointmentId]);
	const { model } = editor({ preset: true, saved });
	await model.resource.reload();
	expect(model.resource.status).toBe('ready');
	expect(model.suggestions[0].line.unitPrice).toBe(5425);
	expect(model.lines).toEqual(lines);
	expect(model.dirty).toBe(false);
});

it('keeps the case with its recipient and clears the previous appointment and notes when starting over', async () => {
	const { model } = editor({ preset: true });
	await model.resource.reload();
	model.notes = 'Notiz A';
	model.physioCase!.diagnosis = 'Fall A';
	model.selectRecipient(partyId);
	expect(model.physioCase?.diagnosis).toBe('Fall A');
	model.selectRecipient('next' as PartyId);
	expect(model.partyId).toBe('next');
	expect(model.notes).toBe('');
	expect(model.physioCase).toBeNull();
	expect(model.appointmentIds).toEqual([]);
	expect(model.lines).toMatchObject([{ description: '', unitPrice: 0 }]);
	expect(model.serviceFrom).toBe(model.issueDate);
});

it('restores missing case fields on an older coded draft without repricing or moving it', async () => {
	const lines: Invoice['lines'] = [{ description: 'Tarif', code: '7301', quantity: 1, unitPrice: 5330, vatRate: 0 }];
	const saved = savedDraft(lines);
	const { model } = editor({ saved });
	await model.resource.reload();
	expect(model.physioCase?.law).toBe('KVG');
	expect(model.dirty).toBe(false);
	model.selectRecipient('next' as PartyId);
	expect(model.partyId).toBe(partyId);
	expect(model.lines).toEqual(lines);
});

it('queues the submitted values once and leaves later edits dirty while a save is pending', async () => {
	const { model, api } = editor({ physio: false });
	await model.resource.reload();
	model.addLine({ description: 'Test', quantity: 1, unitPrice: 300, vatRate: 0 });
	const saving = Promise.withResolvers<Invoice>();
	const create = vi.spyOn(api.invoices, 'create').mockReturnValueOnce(saving.promise);
	const sent = model.save(false);
	expect(await model.save(false)).toBeNull();
	expect(create).toHaveBeenCalledOnce();
	expect(model.busy).toBe(true);
	model.setPrice(0, '8.00');
	model.notes = 'new';
	expect(create.mock.calls[0][0]).toMatchObject({ number: '', lines: [{ unitPrice: 300 }], notes: '' });
	saving.resolve(savedDraft(create.mock.calls[0][0].lines));
	await sent;
	expect(model.busy).toBe(false);
	expect(model.dirty).toBe(true);
});

it('links only the submitted appointments when a new one is picked before the response', async () => {
	const { model, api } = editor({ preset: true });
	const another = { ...appointment, id: 'later' as AppointmentId };
	vi.mocked(api.appointments.list).mockResolvedValue([appointment, another]);
	await model.resource.reload();
	model.physioCase = null;
	model.lines = [{ description: 'Test', quantity: 1, unitPrice: 300, vatRate: 0 }];
	const saving = Promise.withResolvers<Invoice>();
	const update = vi.spyOn(api.appointments, 'update').mockResolvedValue(appointment);
	const saved = { ...savedDraft(model.lines, [appointmentId]), status: 'open' as const };
	vi.spyOn(api.invoices, 'create').mockReturnValueOnce(saving.promise);
	const result = model.save(true);
	model.addAppointment(another);
	saving.resolve(saved);
	expect(await result).toBe(saved);
	expect(update).toHaveBeenCalledExactlyOnceWith(appointmentId, appointment.revision, {
		billedInvoiceId: saved.id,
		status: 'done',
	});
});

it('rejects a changed recipient or invalid service period before calling the writer', async () => {
	const { model, api, notify } = editor({ preset: true });
	await model.resource.reload();
	const create = vi.spyOn(api.invoices, 'create');
	model.partyId = 'different' as PartyId;
	expect(await model.save(false)).toBeNull();
	expect(notify.error).toHaveBeenLastCalledWith('error.ws.invoice.visit_unavailable');
	model.partyId = partyId;
	model.setService('to', '2000-01-01');
	expect(await model.save(false)).toBeNull();
	expect(model.fields.serviceTo).toBe('ui.ws.invoice.service_invalid');
	expect(create).not.toHaveBeenCalled();
});

it('updates the same draft when edits made during creation are saved again', async () => {
	const { model, api } = editor({ physio: false });
	await model.resource.reload();
	model.addLine({ description: 'A', quantity: 1, unitPrice: 10, vatRate: 0 });
	const row = savedDraft(model.lines);
	const create = vi.spyOn(api.invoices, 'create').mockResolvedValue(row);
	const update = vi.spyOn(api.invoices, 'update').mockResolvedValue({ ...row, revision: 2 });
	const first = model.save(false);
	model.notes = 'later';
	await first;
	await model.save(false);
	expect(create).toHaveBeenCalledOnce();
	expect(update).toHaveBeenCalledExactlyOnceWith(row.id, row.revision, expect.objectContaining({ notes: 'later' }));
	expect(model.dirty).toBe(false);
});

it('uses the revision from opening the draft even if the list reloads in the background', async () => {
	const row = savedDraft([{ description: 'Term', quantity: 1, unitPrice: 12, vatRate: 0 }]);
	const { model, api } = editor({ saved: row });
	await model.resource.reload();
	model.notes = 'my note';
	vi.mocked(api.invoices.get).mockResolvedValue({ ...row, revision: row.revision + 1, notes: 'newer edit' });
	await model.resource.reload(true);
	const update = vi.spyOn(api.invoices, 'update').mockRejectedValue(new Error('conflict'));
	expect(await model.save(false)).toBeNull();
	expect(update).toHaveBeenCalledExactlyOnceWith(row.id, row.revision, expect.objectContaining({ notes: 'my note' }));
	expect(model.dirty).toBe(true);
});

it('reports a failed calendar link without discarding the already saved invoice', async () => {
	const { model, api, notify } = editor({ preset: true, physio: false });
	await model.resource.reload();
	const saved = { ...savedDraft(model.lines, [appointmentId]), status: 'open' as const };
	vi.spyOn(api.invoices, 'create').mockResolvedValue(saved);
	vi.spyOn(api.appointments, 'update').mockRejectedValue(new Error('conflict'));
	expect(await model.save(true)).toBe(saved);
	expect(model.dirty).toBe(false);
	expect(notify.error).toHaveBeenCalledOnce();
	expect(notify.success).not.toHaveBeenCalled();
});
