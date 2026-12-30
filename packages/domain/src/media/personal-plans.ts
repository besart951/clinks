/** Revocation remains possible after a patient changes their delivery address. */
export const personalPlanActions = {
	issue: { requiresAddress: true, notify: true },
	extend: { requiresAddress: true, notify: true },
	resend: { requiresAddress: true, notify: true },
	updatePlaylist: { requiresAddress: true, notify: false },
	revoke: { requiresAddress: false, notify: false },
} as const;

interface Duration {
	minDays: number;
	maxDays: number;
	today: string;
}

/** ISO dates in the tenant's calendar, inclusive of both endpoints. */
export function validPlanPeriod(startsOn: string, through: string, limits: Duration, mode: 'issue' | 'extend') {
	const days = (Date.parse(through) - Date.parse(startsOn)) / 86400000 + 1;
	return (
		days >= limits.minDays &&
		days <= limits.maxDays &&
		through >= limits.today &&
		(mode === 'extend' || startsOn >= limits.today)
	);
}

interface CurrentPlan {
	revision: number;
	revoked: boolean;
	through: string;
}
export function canChangePlan(plan: CurrentPlan, revision: number, extension?: string): boolean {
	return !plan.revoked && plan.revision === revision && (extension === undefined || extension > plan.through);
}

type Selection = { kind: 'video' | 'playlist'; id: string };

/** Preserve the chosen order and require a current version of the requested kind. */
export function planSelection<T extends Selection>(items: readonly Selection[], options: readonly T[]): T[] | null {
	const byKey = new Map(options.map((o) => [o.kind + ':' + o.id, o]));
	const selected: T[] = [];
	for (const item of items) {
		const match = byKey.get(item.kind + ':' + item.id);
		if (!match) return null;
		selected.push(match);
	}
	return selected;
}
