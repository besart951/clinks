import type { Workspace } from '#lib/workspace-context.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';

export type BookingAccess = ScopedSource & {
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
};

export function bookingRole({ session }: BookingAccess) {
	if (!session.hasModule('physio') || !session.user || !session.tenantId) return null;
	if (session.can('booking.manage')) return 'manager';
	return session.can('calendar.write') ? 'therapist' : null;
}

export function bookingScope(workspace: BookingAccess) {
	const role = bookingRole(workspace);
	if (!role) return null;
	const scope = sessionScope(workspace);
	return {
		manager: role === 'manager',
		userId: scope.userId,
		active: () => scope.active() && bookingRole(workspace) === role,
	};
}
