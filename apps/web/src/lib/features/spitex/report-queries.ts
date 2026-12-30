import { startOfWeek } from '@clinks/domain/dates';
import { toVisitParty } from '@clinks/domain/spitex-release';
import { type ReportRange } from '@clinks/domain/spitex-report';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';
import { reportDay, type ReportData } from './report-values.ts';

export type ReportReader = PartyReader & {
	readonly api: Pick<Workspace['api'], 'appointments' | 'myVisits' | 'people' | 'weekReleases'>;

	readonly session: Pick<Workspace['session'], 'tenant' | 'user'>;
};

export async function loadReport(source: ReportReader, own: boolean, range: ReportRange): Promise<ReportData> {
	const api = source.api;
	if (own) {
		const user = source.session.user;
		const mine = await api.myVisits();
		return {
			visits: mine.visits,
			clients: mine.clients,
			releases: mine.releases,
			people: user ? [{ id: user.id, name: `${user.firstName} ${user.lastName}`.trim() }] : [],
		};
	}
	const dayOf = reportDay(source.session.tenant?.timeZone);
	const [visits, parties, people, releases] = await Promise.all([
		api.appointments.list((row) => {
			if (row.kind !== 'spitex') return false;
			const date = dayOf(row.start);
			return date >= range.from && date <= range.to;
		}),
		loadPartyViews(source),
		api.people(),
		api.weekReleases.list((row) => row.weekStart >= startOfWeek(range.from) && row.weekStart <= range.to),
	]);
	return {
		visits,
		clients: parties.map((view) => toVisitParty({ ...view.party, displayName: view.name }, view.aggregate)),
		people: people.map(({ id, name }) => ({ id, name })),
		releases,
	};
}
