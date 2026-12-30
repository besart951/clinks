import type { ModuleKey, Permission } from '@clinks/domain/modules';

interface Access {
	can(permission: Permission): boolean;
	hasModule(key: ModuleKey): boolean;
}
export function insightAccess(session: Access) {
	const finance = session.hasModule('finance') && session.can('finance.read');
	const calendar = session.hasModule('calendar') && session.can('calendar.read');
	// The work-block repository requires time.track even for readers of the whole team.
	const team = calendar && session.can('time.track') && session.can('time.approve');
	const physio = calendar && session.hasModule('physio') && session.can('physio.read');
	const spitex = calendar && session.hasModule('spitex') && session.can('spitex.read');
	const contacts = finance && session.hasModule('contacts') && session.can('contacts.read');
	return {
		available: finance || team,
		finance,
		calendar,
		team,
		physio,
		spitex,
		contacts,
		unbilled: finance && (physio || spitex),
	};
}
export const insightDetails = ['revenue', 'owed', 'unbilled', 'team'] as const;
export type InsightDetail = (typeof insightDetails)[number];

export function allowedDetail(detail: string | null, access: ReturnType<typeof insightAccess>) {
	return (
		insightDetails.find(
			(key) => key === detail && (key === 'team' || key === 'unbilled' ? access[key] : access.finance),
		) ?? null
	);
}

export function anchorDate(value: string | null) {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const date = new Date(value + 'T00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export type InsightAccess = ReturnType<typeof insightAccess>;

export function needsAppointments(access: InsightAccess) {
	return access.calendar && (access.unbilled || access.team || access.contacts);
}
