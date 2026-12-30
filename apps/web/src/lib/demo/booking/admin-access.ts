import type { Decision } from './persistence.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { type WorkspaceCache } from '../../data/database.ts';
import { type DemoBookingStore, newDemoBookingState, type DemoBookingState } from './state.ts';
import { type BookingTherapist } from '@clinks/contracts/booking-admin';

export type BookingDatabase = Pick<WorkspaceCache, 'table' | 'request'>;
export type AdminAccess = ReturnType<typeof administration>;
export function administration(
	db: BookingDatabase,
	ctx: RequestContext,
	store: Pick<DemoBookingStore, 'read' | 'write'>,
) {
	const missing = () => mockError(ctx, 'not_found', 'error.ws.not_found');
	function staff(tenantId: string): BookingTherapist[] {
		const ids = new Set(
			db
				.table('memberships')
				.filter((m) => m.tenantId === tenantId && m.status === 'active')
				.map((m) => m.userId),
		);
		return db
			.table('users')
			.filter((u) => ids.has(u.id))
			.map((u) => ({ userId: u.id, displayName: u.firstName + ' ' + u.lastName }));
	}

	function seedPractice(tenantId: string) {
		const team = staff(tenantId);
		const seed = newDemoBookingState(
			tenantId,
			team.map((s) => s.userId),
			ctx.localize,
		);
		const visit = db
			.table('appointments')
			.find((a) => a.tenantId === tenantId && a.kind === 'physio' && a.partyId && a.status === 'planned');
		if (visit?.partyId) {
			const party = db.table('parties').find((x) => x.tenantId === tenantId && x.id === visit.partyId);
			if (party)
				seed.inbox.push({
					appointmentId: visit.id,
					partyId: party.id,
					patientName: party.displayName,
					bookingTypeName: seed.types[0].name,
					startsAt: visit.start,
					endsAt: visit.end,
					seriesId: null,
					hasPrescription: 'yes',
					payerKind: 'kvg',
					note: '',
					addressMismatchWarning: true,
				});
		}
		const practice = db.table('tenants').find((t) => t.id === tenantId);
		if (practice)
			seed.brand = {
				name: practice.name,
				logoDataUrl: practice.logoDataUrl,
				brandColor: practice.brandColor,
				address: practice.address,
				therapists: team.map((p) => ({ ...p, jobTitle: '', avatarColor: practice.brandColor })),
			};
		return seed;
	}

	function withState<T>(
		permission: 'booking.manage' | 'calendar.write',
		action: (s: DemoBookingState, tenant: string, actor: string, manager: boolean) => T,
		commit: 'save' | Decision | 'read' = 'read',
	): Promise<T> {
		let persist: (() => void) | undefined;
		return db.request(
			() => {
				const manager = ctx.can('booking.manage');
				const { tenantId, actorId } = allowedCaller(ctx, manager ? 'booking.manage' : permission);
				if (!ctx.booked('physio')) throw mockError(ctx, 'forbidden', 'error.forbidden');
				const prior = store.read(tenantId);
				const state = prior ?? seedPractice(tenantId);
				const result = action(state, tenantId, actorId, manager);
				if (typeof commit === 'object') persist = () => store.write(tenantId, state, commit);
				else if (commit === 'save' || !prior) {
					try {
						store.write(tenantId, state);
					} catch {
						throw mockError(ctx, 'storage_full', 'error.ws.storage_full');
					}
				}
				return result;
			},
			typeof commit === 'object' ? ['appointments'] : [],
			() => persist?.(),
		);
	}
	function member(tenant: string, target: string, actor: string) {
		const id = target === 'me' ? actor : target;
		if (!staff(tenant).some((x) => x.userId === id)) throw missing();
		return id;
	}

	return { staff, member, withState, missing };
}
