import type { Invoice } from '@clinks/domain/invoices';
import type { EmployeeFacet } from '@clinks/domain/party-facets';
import type { PartyLink } from '@clinks/domain/party-links';
import type { Prescription } from '@clinks/domain/physio';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import type { ListQueries, WorkspaceApi } from '../../data/workspace-api.ts';
import type { Person } from '../../data/workspace-tables.ts';

export type BillingReader = PartyReader & {
	readonly api: ListQueries<'invoices' | 'partyLinks' | 'physioTariffSettings' | 'prescriptions'> &
		Pick<WorkspaceApi, 'people'>;
};
export type BillingSources = {
	settings: PhysioTariffSettings | undefined;
	employees: EmployeeFacet[];
	people: Person[];
	contacts: PartyView[];
	links: PartyLink[];
	prescriptions: Prescription[];
	invoices: Invoice[];
};

export const billingTables = [
	...partyTableNames,
	'invoices',
	'physioTariffSettings',
	'prescriptions',
	'partyLinks',
] as const;

/** One snapshot for the document and the editor. An empty catalogue is meaningful only after a successful read. */
export async function loadBillingSources(workspace: BillingReader): Promise<BillingSources> {
	const { api, session } = workspace;
	const physio = session.hasModule('physio');
	const [contacts, invoices, settings, employees, people, links, prescriptions] = await Promise.all([
		session.can('contacts.read') ? loadPartyViews(workspace) : [],
		api.invoices.list(),
		physio ? api.physioTariffSettings.list() : [],
		physio ? api.employeeFacets.list().catch(() => []) : [],
		physio ? api.people() : [],
		physio ? api.partyLinks.list().catch(() => []) : [],
		physio && session.can('physio.read') ? api.prescriptions.list() : [],
	]);
	return { contacts, invoices, settings: settings[0], employees, people, links, prescriptions };
}
