import type { EmploymentId, PartyId } from '../shared/ids.ts';
import type { CalendarDate, TenantOwned } from '../shared/records.ts';

/**
 * Represents a person working for an organization (e.g. a GP at a group practice or an insurer case worker).
 * Contact points and addresses may reference an `EmploymentId` so work details stay bound to that relationship.
 */
export type PartyEmployment = TenantOwned<EmploymentId> & {
	personPartyId: PartyId;
	organizationPartyId: PartyId;
	roleTitle: string;
	department: string;
	startDate: CalendarDate | null;
	endDate: CalendarDate | null;
	isPrimary: boolean;
};

/** Checks whether an employment period covers `onDate` (defaults to today's ISO calendar date). */
export function isEmploymentActive(
	employment: Pick<PartyEmployment, 'startDate' | 'endDate'>,
	onDate: CalendarDate = new Date().toISOString().slice(0, 10),
): boolean {
	if (employment.startDate && employment.startDate > onDate) return false;
	if (employment.endDate && employment.endDate < onDate) return false;
	return true;
}

/** Filters a list of employments to those active on `onDate`. */
export function activeEmployments(
	employments: readonly PartyEmployment[],
	onDate: CalendarDate = new Date().toISOString().slice(0, 10),
): PartyEmployment[] {
	return employments.filter((employment) => isEmploymentActive(employment, onDate));
}

/** Upserts `next` and ensures at most one primary employment exists per `(personPartyId, tenantId)`. */
export function enforceSinglePrimaryEmployment(
	employments: readonly PartyEmployment[],
	next: PartyEmployment,
): PartyEmployment[] {
	const list = employments.filter((item) => item.id !== next.id);
	const demoted = next.isPrimary
		? list.map((item) =>
				item.tenantId === next.tenantId && item.personPartyId === next.personPartyId && item.isPrimary
					? { ...item, isPrimary: false }
					: item,
			)
		: list;
	return [...demoted, next];
}
