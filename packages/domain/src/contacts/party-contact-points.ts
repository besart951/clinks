import type { ContactPointId, EmploymentId, PartyId } from '../shared/ids.ts';
import type { TenantOwned } from '../shared/records.ts';

export const contactPointChannels = ['email', 'phone', 'mobile', 'fax', 'website'] as const;
export type ContactPointChannel = (typeof contactPointChannels)[number];

export const contactPointContexts = ['private', 'business', 'emergency', 'billing', 'care'] as const;
export type ContactPointContext = (typeof contactPointContexts)[number];

/** A typed communication endpoint attached to a party and optionally scoped to an employment relation. */
export type PartyContactPoint = TenantOwned<ContactPointId> & {
	partyId: PartyId;
	channel: ContactPointChannel;
	context: ContactPointContext;
	employmentId: EmploymentId | null;
	value: string;
	label: string;
	isPrimary: boolean;
};

export function isContactPointChannel(value: unknown): value is ContactPointChannel {
	return typeof value === 'string' && (contactPointChannels as readonly string[]).includes(value);
}

export function isContactPointContext(value: unknown): value is ContactPointContext {
	return typeof value === 'string' && (contactPointContexts as readonly string[]).includes(value);
}

/** Normalizes a contact point value for comparison and deduplication (e.g. lowercasing emails). */
export function normalizeContactPointValue(channel: ContactPointChannel, value: string): string {
	const trimmed = value.trim();
	return channel === 'email' ? trimmed.toLowerCase() : trimmed;
}

type PartyContactPointScope = Pick<PartyContactPoint, 'channel' | 'context' | 'employmentId'>;

/** One main entry per channel, context and work relationship, as the database keeps it. */
export function contactPointScope(point: PartyContactPointScope): string {
	return `${point.channel}|${point.context}|${point.employmentId ?? ''}`;
}

export function sameContactPointPrimaryScope(a: PartyContactPoint, b: PartyContactPoint) {
	return a.tenantId === b.tenantId && a.partyId === b.partyId && contactPointScope(a) === contactPointScope(b);
}

/** Selects the best contact point for `channel` following `preferredContexts`, preferring primary entries first. */
export function primaryContactPoint(
	points: readonly PartyContactPoint[],
	channel: ContactPointChannel,
	preferredContexts: readonly ContactPointContext[],
	employmentId: EmploymentId | null = null,
): PartyContactPoint | null {
	const candidates = points.filter((point) => point.channel === channel && point.value.trim() !== '');
	if (candidates.length === 0) return null;

	const pickBest = (pool: readonly PartyContactPoint[]) => pool.find((item) => item.isPrimary) ?? pool[0] ?? null;

	if (employmentId !== null) {
		const forEmployment = candidates.filter((item) => item.employmentId === employmentId);
		const match = pickBest(forEmployment);
		if (match) return match;
	}

	for (const context of preferredContexts) {
		const inContext = candidates.filter((item) => item.context === context);
		const match = pickBest(inContext);
		if (match) return match;
	}

	return pickBest(candidates);
}

/**
 * Upserts `next` and demotes any conflicting `isPrimary` point sharing `(tenantId, partyId, channel, context, employmentId)`.
 */
export function enforceSinglePrimaryContactPoint(
	points: readonly PartyContactPoint[],
	next: PartyContactPoint,
): PartyContactPoint[] {
	const others = points.filter((point) => point.id !== next.id);
	const adjusted = next.isPrimary
		? others.map((point) =>
				sameContactPointPrimaryScope(point, next) && point.isPrimary ? { ...point, isPrimary: false } : point,
			)
		: others;
	return [...adjusted, next];
}
