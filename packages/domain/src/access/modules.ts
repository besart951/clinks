// The fixed sets the access model is built from: modules, plans, industries and permissions.

export const moduleKeys = [
	'contacts',
	'calendar',
	'documents',
	'mail',
	'finance',
	'planner',
	'physio',
	'spitex',
] as const;

export type ModuleKey = (typeof moduleKeys)[number];

export const coreModules: readonly ModuleKey[] = ['contacts', 'calendar', 'documents'];

export const planCodes = ['starter', 'team', 'business'] as const;

export type PlanCode = (typeof planCodes)[number];

export const industries = ['physio', 'spitex', 'services'] as const;

export type Industry = (typeof industries)[number];

export const permissions = [
	'contacts.read',
	'contacts.write',
	/** Create, rename, order and archive the workspace's contact labels (Einstellungen › Merkmale). */
	'contacts.labels.manage',
	'booking.manage',
	'calendar.read',
	'calendar.write',
	'documents.read',
	'documents.write',
	'mail.read',
	'mail.write',
	/** Send personal mail from the workspace's business senders (e.g. info@), not only from one's own. */
	'mail.business',
	'finance.read',
	'finance.write',
	'planner.read',
	'planner.write',
	'physio.read',
	'physio.write',
	'physio.media.edit',
	'physio.media.publish',
	'physio.media.assign',
	'physio.media.sell',
	'spitex.read',
	'spitex.write',
	'spitex.media.edit',
	'spitex.media.publish',
	'spitex.media.assign',
	'spitex.media.sell',
	/** Only the caller's own visits, and only in weeks that are released. `spitex.read` includes it. */
	'spitex.own.read',
	/** Release a week's plan to the staff, and withdraw it again. */
	'spitex.release',
	/** Record one's own working time and hand in the week. */
	'time.track',
	/** See the team's working time and approve or hand back weeks. */
	'time.approve',
	'team.manage',
	'roles.manage',
	'billing.manage',
	'settings.manage',
	'audit.read',
] as const;

export type Permission = (typeof permissions)[number];

type PermissionArea = Permission extends `${infer Area}.${string}` ? Area : never;

/** Areas named after modules inherit that module. Other areas must declare their owner explicitly. */
const otherAreas = {
	booking: 'physio',
	time: null,
	team: null,
	roles: null,
	billing: null,
	settings: null,
	audit: null,
} satisfies Record<Exclude<PermissionArea, ModuleKey>, ModuleKey | null>;
const owners = new Map<string, ModuleKey | null>([
	...moduleKeys.map((name) => [name, name] as const),
	...Object.entries(otherAreas),
]);

/** Only optional modules need a separate entitlement check. */
export function requiredModule(permission: Permission | null): ModuleKey | null {
	if (permission === null) return null;
	const owner = owners.get(permission.split('.')[0]);
	return owner && !coreModules.includes(owner) ? owner : null;
}

export function moduleAllows(permission: Permission | null, booked: (module: ModuleKey) => boolean): boolean {
	const required = requiredModule(permission);
	return required === null || booked(required);
}
