import type { Appointment } from '@clinks/domain/appointments';
import type { InvoiceId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import type { ListQueries, WorkspaceApi } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { BillingReader } from './billing-data.ts';
import { billingTables, loadBillingSources, type BillingSources } from './billing-data.ts';
import { canReviewVisits, invoiceCandidate, unbilledVisit, visitInvoices } from './unbilled-visits.ts';

export type EditorReader = BillingReader &
	Pick<Workspace, 'changes'> & {
		readonly api: ListQueries<'appointments' | 'visitServices'> & {
			readonly invoices: Pick<WorkspaceApi['invoices'], 'get'>;
		};
	};

export interface EditorData extends BillingSources {
	appointments: Appointment[];
	invoice: Invoice | null;
}

export function invoiceResource(
	workspace: EditorReader,
	editing: () => InvoiceId | null,
	initialize: (data: EditorData) => void,
) {
	return new Resource<EditorData>(
		workspace.changes,
		[...billingTables, 'appointments', 'visitServices'],
		async () => {
			const id = editing();
			const spitex = canReviewVisits(workspace.session) && workspace.session.can('finance.write');
			const [billing, candidates, invoice, services] = await Promise.all([
				loadBillingSources(workspace),
				workspace.session.can('calendar.read')
					? workspace.api.appointments.list(invoiceCandidate)
					: Promise.resolve([]),
				id ? workspace.api.invoices.get(id) : Promise.resolve(null),
				spitex ? workspace.api.visitServices.list() : [],
			]);
			const linked = visitInvoices(billing.invoices, id);
			const proofs = new Map(services.map((s) => [s.appointmentId, s.partyId]));
			const now = new Date();
			const appointments = candidates.filter(
				(row) =>
					row.kind !== 'spitex' ||
					(spitex && unbilledVisit(row, now) && proofs.get(row.id) === row.partyId && !linked.has(row.id)),
			);
			return { ...billing, appointments, invoice };
		},
		initialize,
	);
}
