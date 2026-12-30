import { partyTableNames } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { agendaPathFor } from './dashboard-access.ts';
import { type DashboardSource, dashboardRows } from './queries.ts';
import { type DashboardData, dashboardSummary } from './summary.ts';

type DashboardContext = DashboardSource &
	Pick<Workspace, 'changes'> & {
		readonly platform: Pick<Workspace['platform'], 'preferences'>;
	};
const dismissKey = 'clinks.workspace.setup_dismissed';

/** Today at a glance: own appointments, tasks, unread mail, receivables and recent activity. */
export class DashboardModel {
	readonly resource: Resource<DashboardData>;
	setupDismissed = $state(false);
	#workspace: DashboardContext;

	constructor(workspace: DashboardContext, now: () => Date = () => new Date()) {
		this.#workspace = workspace;
		this.setupDismissed = workspace.platform.preferences.read(`${dismissKey}.${workspace.session.tenantId}`, false);
		this.resource = new Resource(
			workspace.changes,
			[
				'appointments',
				'tasks',
				'mails',
				'invoices',
				'audit',
				...partyTableNames,
				'tenants',
				'invitations',
				'roles',
				'memberships',
			],
			async () => dashboardSummary(await dashboardRows(workspace, now())),
		);
	}

	/** Staff with only their own visit plan open it directly from the agenda: the calendar's list of their visits. */
	get agendaPath() {
		return agendaPathFor(this.#workspace.session);
	}

	greeting(now: Date = new Date()): string {
		const hour = now.getHours();
		return hour < 11
			? 'ui.ws.dashboard.good_morning'
			: hour < 17
				? 'ui.ws.dashboard.good_day'
				: 'ui.ws.dashboard.good_evening';
	}

	dismissSetup() {
		this.setupDismissed = true;
		this.#workspace.platform.preferences.write(`${dismissKey}.${this.#workspace.session.tenantId}`, true);
	}
}
