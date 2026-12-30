import type { Appointment, PhysioService } from '@clinks/domain/appointments';
import { physioServices } from '@clinks/domain/appointments';
import { appointmentCharge, physioPrices } from '@clinks/domain/billing-rates';
import { toCalendarDate } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import type { InvoiceLine, PhysioCase } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type BillingSources } from './billing-data.ts';
import { hourlySuggestion, invoiceSuggestions, type LineSuggestion } from './invoice-suggestions.ts';
import { PhysioBilling } from './physio-billing.ts';

type PricingContext = Pick<Workspace, 't'> & {
	readonly session: Pick<Workspace['session'], 'tenant' | 'tenantId' | 'user' | 'hasModule' | 'can'>;
	readonly i18n: Pick<Workspace['i18n'], 'date'>;
};
type PricingInputs = { partyId: PartyId | null; issueDate: CalendarDate; physioCase: PhysioCase | null };

/** Builds suggested prices from current tariffs and recent invoices. The editor owns any manual overrides. */
export class InvoicePricing {
	constructor(
		private readonly workspace: PricingContext,
		private readonly physio: Pick<PhysioBilling, 'line' | 'appointmentLines' | 'defaultCase'>,
	) {}
	suggestions(input: PricingInputs, data: Pick<BillingSources, 'contacts' | 'invoices'>): LineSuggestion[] {
		const { session } = this.workspace;
		const { tenantId } = session;
		const standards = session.hasModule('physio') ? this.#tariffSuggestions(input) : [];
		const spitex = session.hasModule('spitex') && session.can('spitex.read');
		if (spitex || !standards.length) {
			const label = this.workspace.t(spitex ? 'ui.ws.invoice.spitex_hour' : 'ui.ws.invoice.service_hour');
			standards.push(hourlySuggestion(label, spitex));
		}
		const partyId = input.partyId;
		const recipient =
			tenantId &&
			partyId &&
			session.hasModule('finance') &&
			session.can('finance.read') &&
			session.can('contacts.read') &&
			data.contacts.some((p) => p.id === partyId)
				? { tenantId, partyId, asOf: input.issueDate }
				: null;
		return invoiceSuggestions(standards, data.invoices, recipient);
	}

	/** By tariff where the practice has a catalog (flat rates and the usual surcharges), else the fixed prices. */
	#tariffSuggestions(input: PricingInputs): LineSuggestion[] {
		const me = this.workspace.session.user?.id ?? null;
		const coded = (['7301', '7311', '7350', '7354'] as const).flatMap((code) => {
			const line = this.physio.line(code, input.issueDate, me, input.physioCase?.law);
			return line ? [{ label: `${code} ${line.description}`, line }] : [];
		});
		if (coded.length) return coded;
		return physioServices.map((service) => ({
			label: this.workspace.t(`ui.ws.physio.service.${service}`),
			line: this.#tariffLine(service),
		}));
	}

	date(row: Appointment) {
		return row.kind === 'spitex'
			? calendarDateIn(row.start, tenantZone(this.workspace.session))
			: toCalendarDate(row.start);
	}

	#tariffLine(service: PhysioService): InvoiceLine {
		return {
			description: this.workspace.t(`ui.ws.invoice.tariff.${service}`),
			unitPrice: physioPrices[service],
			quantity: 1,
			vatRate: 0,
		};
	}

	forAppointment(appointment: Appointment, physioCase: PhysioCase | null) {
		const tariff = this.physio.appointmentLines(appointment, physioCase?.law);
		if (!tariff) return { lines: [this.#lineFor(appointment)], physioCase };
		return {
			lines: tariff,
			physioCase: physioCase ?? (appointment.partyId ? this.physio.defaultCase(appointment.partyId) : null),
		};
	}
	#lineFor(appointment: Appointment): InvoiceLine {
		const date = this.workspace.i18n.date(this.date(appointment));
		if (appointment.kind === 'physio' && appointment.service && appointment.service in physioPrices) {
			const tariff = this.#tariffLine(appointment.service as PhysioService);
			return { ...tariff, description: `${tariff.description} (${date})` };
		}
		const charge = appointmentCharge(appointment);
		return {
			description: `${appointment.title} (${date})`,
			quantity: charge.quantity,
			unitPrice: charge.unitPrice,
			vatRate: appointment.kind === 'spitex' ? 0 : 810,
		};
	}
}
