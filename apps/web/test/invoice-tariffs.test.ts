import { expect, it, vi } from 'vitest';
import type { AppointmentId, InvoiceId, PartyId, TenantId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import { physioPrices } from '@clinks/domain/billing-rates';
import { InvoiceEditorModel } from '../src/lib/features/finance/invoice-editor.svelte.ts';
import type { Workspace } from '../src/lib/workspace.svelte.ts';

const appointmentId = 'visit' as AppointmentId;
const partyId = 'patient' as PartyId;
const appointment = {
	id: appointmentId,
	partyId,
	kind: 'physio',
	service: 'general',
	start: '2026-10-02T08:00:00Z',
	assigneeId: 'therapist',
};
const catalog = [
	{
		canton: 'BE',
		pointValues: [{ canton: 'BE', value: 1130, validFrom: '2025-01-01' }],
	},
] as PhysioTariffSettings[];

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
	const tariffs = vi.fn<() => Promise<PhysioTariffSettings[]>>().mockResolvedValue(catalog);
	const invoices = vi.fn().mockResolvedValue([]);
	const prescriptions = vi.fn().mockResolvedValue([]);
	const empty = async () => [];
	const workspace = {
		t: String,
		i18n: { date: String },
		session: {
			hasModule: (name: string) => name === 'finance' || (name === 'physio' && physio),
			can: (permission: string) => ['finance.read', 'finance.write', 'calendar.read'].includes(permission),
		},
		api: {
			appointments: { list: async () => [appointment] },
			physioTariffSettings: { list: tariffs },
			invoices: { list: invoices, get: async () => saved },
			employeeFacets: { list: empty },
			partyLinks: { list: empty },
			prescriptions: { list: prescriptions },
			people: empty,
		},
	} as unknown as Workspace;
	const model = new InvoiceEditorModel(workspace, saved?.id ?? null, {
		partyId,
		appointmentId: preset ? appointmentId : null,
	});
	return { model, tariffs, invoices, prescriptions };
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
