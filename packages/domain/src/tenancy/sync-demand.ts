import type { ModuleKey, Permission } from '../access/modules.ts';
import { productBooked, productOf } from './products.ts';
import type { Role, Tenant } from './tenancy.ts';

/** Candidate streams only. PowerSync checks membership, the tenant claim and row-level scope independently. */
interface StreamGroup {
	readonly anyOf: readonly Permission[];
	readonly streams: readonly string[];
}

const parties = ['contacts.read', 'finance.read', 'physio.read', 'spitex.read'] as const;
const care = ['spitex.read', 'spitex.own.read'] as const;
const hours = ['time.track', 'time.approve'] as const;

export const syncGroups = {
	base: { anyOf: [], streams: ['system', 'directory', 'notifications'] },
	identity: {
		anyOf: ['contacts.read'],
		streams: [
			'parties',
			'party_people',
			'party_organizations',
			'party_employments',
			'party_contact_points',
			'party_addresses',
			'employee_facets',
			'referrer_facets',
		],
	},
	links: { anyOf: parties, streams: ['party_links', 'party_roles', 'contact_label_groups', 'contact_labels'] },
	contacts: { anyOf: ['contacts.read'], streams: ['contact_comments'] },
	clients: { anyOf: ['spitex.read'], streams: ['client_facets'] },
	patients: { anyOf: ['physio.read'], streams: ['patient_facets'] },
	billing: { anyOf: ['finance.read'], streams: ['finance_facets'] },
	calendar: { anyOf: ['calendar.read'], streams: ['appointments'] },
	planning: { anyOf: ['spitex.read'], streams: ['spitex_planning', 'spitex_visit_needs'] },
	releases: { anyOf: care, streams: ['spitex_week_releases'] },
	visits: {
		anyOf: ['spitex.own.read'],
		streams: [
			'my_visits',
			'visit_parties',
			'visit_party_addresses',
			'visit_party_contact_points',
			'visit_links',
			'visit_link_parties',
			'visit_link_contact_points',
		],
	},
	care: {
		anyOf: care,
		streams: [
			'care_orders',
			'visit_services',
			'care_months',
			'care_goals',
			'medications',
			'vital_limits',
			'vital_signs',
			'wounds',
			'wound_entries',
		],
	},
	records: { anyOf: ['spitex.read'], streams: ['spitex_notes', 'time_entries'] },
	documents: { anyOf: ['documents.read'], streams: ['folders', 'documents'] },
	invoices: { anyOf: ['finance.read'], streams: ['invoices'] },
	expenses: { anyOf: ['finance.read'], streams: ['expenses'] },
	finance: { anyOf: ['finance.read'], streams: ['invoice_comments', 'physio_tariff_settings'] },
	tasks: { anyOf: ['planner.read'], streams: ['tasks'] },
	comments: { anyOf: ['planner.read'], streams: ['task_comments'] },
	inbox: { anyOf: ['mail.read'], streams: ['mails'] },
	mail: { anyOf: ['mail.read'], streams: ['templates', 'campaigns'] },
	prescriptions: { anyOf: ['physio.read'], streams: ['prescriptions'] },
	physio: { anyOf: ['physio.read'], streams: ['physio_notes'] },
	blocks: { anyOf: hours, streams: ['work_time_blocks'] },
	time: { anyOf: hours, streams: ['work_time_days', 'work_time_weeks', 'work_time_accounts', 'vacation_requests'] },
	targets: { anyOf: [...hours, 'contacts.read', 'team.manage'], streams: ['employee_target_times'] },
	activity: { anyOf: ['audit.read'], streams: ['audit'] },
	booking: { anyOf: ['booking.manage'], streams: ['booking_configuration'] },
} as const satisfies Record<string, StreamGroup>;

type Group = keyof typeof syncGroups;
export type SyncStream = (typeof syncGroups)[Group]['streams'][number];

const directory = ['identity', 'links', 'clients', 'patients', 'billing'] as const;
const agenda = ['calendar', 'planning', 'releases', 'visits'] as const;
const overview = [...directory, 'calendar', 'tasks', 'inbox', 'invoices'] as const;
interface Workflow {
	readonly anyOf: readonly Permission[];
	readonly groups: readonly Group[];
}

// A disabled workflow must not activate even its otherwise readable support data.
const needs = {
	contacts: { anyOf: ['contacts.read'], groups: [...directory, 'contacts', 'targets'] },
	calendar: {
		anyOf: ['calendar.read', 'planner.read', ...care],
		groups: [...directory, ...agenda, 'tasks', 'comments', 'targets', 'booking'],
	},
	documents: { anyOf: ['documents.read'], groups: ['documents', ...directory] },
	planner: { anyOf: ['planner.read'], groups: ['tasks', 'comments', ...directory] },
	mail: { anyOf: ['mail.read'], groups: ['inbox', 'mail', ...directory] },
	finance: {
		anyOf: ['finance.read'],
		groups: ['invoices', 'expenses', 'finance', ...directory, 'calendar', 'documents', 'prescriptions'],
	},
	physio: {
		anyOf: ['physio.read'],
		groups: ['physio', 'prescriptions', ...directory, 'calendar', 'documents', 'invoices', 'booking'],
	},
	spitex: { anyOf: ['spitex.read'], groups: [...directory, ...agenda, 'records', 'care', 'targets', 'documents'] },
	visits: { anyOf: care, groups: ['planning', 'visits', 'releases', 'care', 'identity', 'links'] },
	time: { anyOf: hours, groups: ['blocks', 'time', 'targets'] },
	team: { anyOf: ['team.manage', 'time.approve'], groups: ['targets'] },
	dashboard: { anyOf: [], groups: [...overview, 'activity', 'planning', 'visits', 'releases'] },
	search: { anyOf: [], groups: overview },
	reports: { anyOf: ['finance.read'], groups: ['invoices', 'expenses', 'calendar', 'planning', 'blocks', 'identity'] },
	activity: { anyOf: ['audit.read'], groups: ['activity', 'identity'] },
	booking: { anyOf: ['booking.manage'], groups: ['booking', 'calendar'] },
} as const satisfies Record<ModuleKey, Workflow> & Record<string, Workflow>;

export type SyncWorkflow = keyof typeof needs;
export const syncWorkflows = Object.keys(needs) as SyncWorkflow[];

export interface SyncScope {
	tenant: Pick<Tenant, 'id' | 'plan' | 'enabledModules'>;
	/** Persisted role permissions for a confirmed, active membership. */
	role: Pick<Role, 'tenantId' | 'permissions'>;
}

function active(scope: SyncScope | null): scope is SyncScope {
	return scope !== null && scope.tenant.id === scope.role.tenantId;
}

function available(scope: SyncScope, permission: Permission) {
	return scope.role.permissions.includes(permission) && productBooked(scope.tenant, productOf(permission));
}

/** Union of active and offline-required workflows. No subscription or cache side effects. */
export function workspaceStreams(scope: SyncScope | null, workflows: readonly SyncWorkflow[]): SyncStream[] {
	if (!active(scope)) return [];
	const groups = new Set<Group>(['base']);
	for (const workflow of workflows) {
		const { anyOf: required, groups: dependencies } = needs[workflow];
		if (required.length && !required.some((permission) => available(scope, permission))) continue;
		for (const group of dependencies) {
			if (workflow === 'reports' && group === 'blocks' && !available(scope, 'time.approve')) continue;
			groups.add(group);
		}
	}
	const result: SyncStream[] = [];
	for (const key of groups) {
		const { anyOf, streams } = syncGroups[key];
		// The current sync_access projection (0068) excludes team.manage even on target times.
		if (!anyOf.length || anyOf.some((permission) => permission !== 'team.manage' && available(scope, permission)))
			result.push(...streams);
	}
	return result;
}

/** Flutter currently only reads display_name from parties. */
export function mobileDirectoryStreams(scope: SyncScope | null): SyncStream[] {
	return active(scope) && available(scope, 'contacts.read') ? ['parties'] : [];
}
