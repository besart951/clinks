import type { Appointment } from '@clinks/domain/appointments';
import type { ListQueries } from '../../data/workspace-api.ts';
import { type CareMonth, type CareOrder, type KlvCategory, type VisitService } from '@clinks/domain/care-services';
import type { PartyId } from '@clinks/domain/ids';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

export type CareReader = Pick<Workspace, 'changes'> & {
	readonly api: ListQueries<'careOrders' | 'visitServices' | 'careMonths'>;
};

/** One zone for the monthly overview and all visit records, including reports. */
export function careTimeZone(workspace: { session: Pick<Workspace['session'], 'tenant'> }): string {
	return tenantZone(workspace.session);
}

/** The labels of the KLV categories, for every screen that shows them. */
export const klvCategoryLabels = {
	a: 'ui.ws.care.category_a',
	b: 'ui.ws.care.category_b',
	c: 'ui.ws.care.category_c',
} as const satisfies Record<KlvCategory, string>;

/** «24.4» hours from minutes: easier to read than «1465 min». */
export function careHours(locale: string, minutes: number): string {
	return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);
}

/** Minutes are recorded in steps of five, as they are billed. */
export const minuteStep = 5;

export type CareData = { orders: CareOrder[]; services: VisitService[]; months: CareMonth[] };

export const careTables = ['careOrders', 'visitServices', 'careMonths'] as const;

type VisitScope = Pick<Appointment, 'id' | 'partyId'>;

/** Only the monthly overview needs all the client's visits. An appointment without
 * a client has no clinical records to load. */
export async function loadCare({ api }: CareReader, scope: 'all' | VisitScope): Promise<CareData> {
	if (scope !== 'all' && !scope.partyId) return { orders: [], services: [], months: [] };
	const ofParty = (row: { partyId: PartyId }) => scope === 'all' || row.partyId === scope.partyId;
	const [orders, services, months] = await Promise.all([
		api.careOrders.list(ofParty),
		api.visitServices.list((row) => scope === 'all' || (ofParty(row) && row.appointmentId === scope.id)),
		api.careMonths.list(ofParty),
	]);
	return { orders, services, months };
}
