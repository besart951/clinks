import type { BookingType, BookingTypeAssignee } from './booking.ts';

type StaffMember = Pick<BookingTypeAssignee, 'userId'>;
type Offering = Pick<BookingType, 'onlineBookable' | 'archived'> & { assigneeIds: readonly string[] };

/** An empty assignment means the whole active team, including staff with custom hours. */
export function bookingAssignees(staff: readonly StaffMember[], assignment: readonly string[]) {
	const allowed = new Set(assignment);
	return staff.filter(({ userId }) => !allowed.size || allowed.has(userId)).map(({ userId }) => userId);
}

/** A restricted type must never become unrestricted when its last assignee goes offline. */
export function publishedCatalog<T extends Offering, P extends StaffMember>(
	offered: readonly T[],
	onlineStaff: readonly P[],
) {
	const available = new Set(onlineStaff.map(({ userId }) => userId));
	const visible = new Set<string>();
	let entireTeam = false;
	const bookingTypes = offered.flatMap((type) => {
		if (type.archived || !type.onlineBookable) return [];
		const assigneeIds = type.assigneeIds.filter((id) => available.has(id));
		if (type.assigneeIds.length && !assigneeIds.length) return [];
		if (!assigneeIds.length) entireTeam = true;
		for (const id of assigneeIds) visible.add(id);
		return [{ ...type, assigneeIds }];
	});
	const therapists = onlineStaff.filter(({ userId }) => entireTeam || visible.has(userId));
	return { bookingTypes, therapists };
}
