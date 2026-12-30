import type { Appointment } from '@clinks/domain/appointments';
import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';
import type { Workspace } from '../../workspace-context.ts';
import type { WorkspaceApi } from '../../data/workspace-api.ts';
import { type EditorData } from './invoice-data.ts';

export interface InvoiceWriter {
	readonly api: {
		readonly appointments: Pick<WorkspaceApi['appointments'], 'update'>;
		readonly invoices: Pick<WorkspaceApi['invoices'], 'update' | 'create'>;
	};
	readonly session: Pick<Workspace['session'], 'can' | 'tenantId'>;
}

export type EditableInvoice = Pick<
	Invoice,
	'issueDate' | 'dueDate' | 'lines' | 'notes' | 'appointmentIds' | 'physioCase'
> & { serviceFrom: CalendarDate; serviceTo: CalendarDate };
export type InvoiceSheet = Pick<
	Invoice,
	| 'kind'
	| 'status'
	| 'number'
	| 'issueDate'
	| 'dueDate'
	| 'lines'
	| 'notes'
	| 'payments'
	| 'serviceFrom'
	| 'serviceTo'
	| 'reminders'
>;

export type Submission = EditableInvoice & { partyId: PartyId; status: 'open' | 'draft' };
type Candidates = Pick<EditorData, 'appointments' | 'prescriptions'>;

/** Locally catch selections that were invalidated by a subsequent sync before queueing them. */
export function draftProblem(data: Candidates, base: Invoice | null, draft: Submission) {
	const { partyId, appointmentIds, physioCase, serviceFrom, serviceTo } = draft;
	if (
		appointmentIds.some(
			(id) =>
				!data.appointments.some((row) => row.id === id && row.partyId === partyId) &&
				!(base?.partyId === partyId && base.appointmentIds.includes(id)),
		)
	)
		return { key: 'error.ws.invoice.visit_unavailable' };
	const prescriptionId = physioCase?.prescriptionId;
	if (prescriptionId && data.prescriptions.some((p) => p.id === prescriptionId && p.partyId !== partyId))
		return { key: 'error.ws.invoice.recipient_mismatch' };
	if (serviceTo < serviceFrom) return { key: 'ui.ws.invoice.service_invalid', field: 'serviceTo' };
	return null;
}

/** The backend owns numbering. Assign only the appointments in the submitted snapshot. */
export async function submitInvoice(
	{ api, session }: InvoiceWriter,
	base: Invoice | null,
	appointments: readonly Appointment[],
	draft: Submission,
) {
	const saved = base
		? await api.invoices.update(base.id, base.revision, draft)
		: await api.invoices.create({
				...draft,
				number: '',
				kind: 'invoice',
				payments: [],
				reminderLevel: 0,
				reminders: [],
				documentId: null,
				pdfSha256: null,
			});

	// A local invoice and the calendar changes are distinct repository writes.
	// Re-creating the invoice after a failed back-link would double bill the same visits.
	const linked =
		draft.status === 'draft' ||
		!session.can('calendar.write') ||
		(await linkAppointments(api, session, saved, appointments, draft.appointmentIds));
	return { saved, linked };
}

async function linkAppointments(
	api: Pick<InvoiceWriter['api'], 'appointments'>,
	session: InvoiceWriter['session'],
	saved: Invoice,
	appointments: readonly Appointment[],
	ids: readonly AppointmentId[],
) {
	let complete = true;
	for (const row of appointments) {
		if (!ids.includes(row.id)) continue;
		if (session.tenantId !== saved.tenantId || !session.can('calendar.write')) return false;
		try {
			await api.appointments.update(row.id, row.revision, { billedInvoiceId: saved.id, status: 'done' });
		} catch {
			complete = false;
		}
	}
	return complete;
}
