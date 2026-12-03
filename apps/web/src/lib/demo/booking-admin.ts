import { type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import { type WorkspaceCache } from '../data/database.ts';
import { DemoBookingStore, newDemoBookingState, starterTypes, type DemoBookingState } from './booking-state.ts';
import type { BookingAdminRepository } from '../data/booking-admin.ts';
import {
	bookingSettingsInput,
	bookingTypeInput,
	availabilityWeekInput,
	availabilityOverrideInput,
	type BookingTherapist,
} from '@clinks/contracts/booking-admin';
import { newId } from '@clinks/domain/ids';
import { swissPublicHolidays } from '@clinks/domain/swiss-holidays';
import { detectOverrideConflicts } from '@clinks/domain/availability';

export function demoBookingAdmin(
	db: WorkspaceCache,
	ctx: RequestContext,
	store: DemoBookingStore,
	templates: BookingAdminRepository['contractTemplates'],
): BookingAdminRepository {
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
	function state(tenantId: string) {
		const existing = store.read(tenantId);
		if (existing) return existing;
		const seed = newDemoBookingState(
			tenantId,
			staff(tenantId).map((s) => s.userId),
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
				therapists: staff(tenantId).map((p) => ({ ...p, jobTitle: '', avatarColor: practice.brandColor })),
			};
		store.write(tenantId, seed);
		return seed;
	}
	function withState<T>(
		permission: 'booking.manage' | 'calendar.write',
		action: (s: DemoBookingState, tenant: string, actor: string) => T,
		write = false,
	): Promise<T> {
		return db.request(() => {
			const { tenantId, actorId } = allowedCaller(ctx, permission);
			const s = state(tenantId);
			const result = action(s, tenantId, actorId);
			if (write) store.write(tenantId, s);
			return result;
		});
	}
	function member(tenant: string, target: string, actor: string) {
		const id = target === 'me' ? actor : target;
		if (!staff(tenant).some((x) => x.userId === id)) throw missing();
		return id;
	}
	return {
		settings: () => withState('booking.manage', (s) => s.settings),
		saveSettings(input) {
			return withState(
				'booking.manage',
				(s, tenant) => {
					const next = bookingSettingsInput.parse(input);
					if (s.settings.revision !== next.revision) throw mockError(ctx, 'conflict', 'error.conflict');
					if (
						next.slug &&
						db.table('tenants').some((t) => t.id !== tenant && store.read(t.id)?.settings.slug === next.slug)
					)
						throw mockError(ctx, 'conflict', 'error.conflict');
					s.settings = { ...s.settings, ...next, revision: s.settings.revision + 1 };
					return s.settings;
				},
				true,
			);
		},
		therapists: () => withState('booking.manage', (_, t) => staff(t)),
		contractTemplates: async () => {
			allowedCaller(ctx, 'booking.manage');
			return templates();
		},
		types: () =>
			withState('booking.manage', (s) => s.types.filter((x) => !x.archived).sort((a, b) => a.position - b.position)),
		saveType(input, prev) {
			return withState(
				'booking.manage',
				(s, tenant) => {
					const record = bookingTypeInput.parse(input);
					const eligible = new Set(staff(tenant).map((x) => x.userId));
					if (record.assigneeIds.some((id) => !eligible.has(id))) throw missing();
					const existing = prev ? s.types.find((r) => r.id === prev.id && !r.archived) : null;
					if (prev && !existing) throw missing();
					if (prev && prev.revision !== existing?.revision) throw mockError(ctx, 'conflict', 'error.conflict');
					const row = {
						...record,
						id: existing?.id ?? newId(),
						archived: false,
						revision: (existing?.revision ?? 0) + 1,
					};
					s.types = [...s.types.filter((x) => x.id !== row.id), row];
					return row;
				},
				true,
			);
		},
		archiveType: (id) =>
			withState(
				'booking.manage',
				(s) => {
					const item = s.types.find((x) => x.id === id);
					if (!item) throw missing();
					item.archived = true;
					item.revision++;
				},
				true,
			),
		seedTypes: () =>
			withState(
				'booking.manage',
				(s) => {
					const seeds = starterTypes(ctx.localize);
					for (const [index, type] of seeds.entries()) {
						if (s.seededTypes.includes(index)) continue;
						s.types.push(type);
						s.seededTypes.push(index);
					}
					return s.types.filter((x) => !x.archived);
				},
				true,
			),
		rules: (user) =>
			withState(
				user === 'me' ? 'calendar.write' : 'booking.manage',
				(s, t, actor) => s.rules[member(t, user, actor)] ?? [],
			),
		saveRules: (user, rules) =>
			withState(
				user === 'me' ? 'calendar.write' : 'booking.manage',
				(s, t, actor) => {
					s.rules[member(t, user, actor)] = availabilityWeekInput.parse({ rules }).rules;
				},
				true,
			),
		overrides: () =>
			withState(ctx.can('booking.manage') ? 'booking.manage' : 'calendar.write', (s, _t, actor) =>
				s.overrides.filter((o) => ctx.can('booking.manage') || o.userId === null || o.userId === actor),
			),
		saveOverride: (input, confirm) =>
			withState(
				input.userId === ctx.actorId() ? 'calendar.write' : 'booking.manage',
				(s, t, actor) => {
					const o = availabilityOverrideInput.parse(input);
					if (o.userId) member(t, o.userId, actor);
					const appointments = db
						.table('appointments')
						.filter((a) => a.tenantId === t)
						.map((a) => ({
							id: a.id,
							assigneeId: a.assigneeId,
							startsAt: a.start,
							endsAt: a.end,
							status: a.status,
							patientName:
								db.table('parties').find((p) => p.id === a.partyId && p.tenantId === t)?.displayName ?? a.title,
						}));
					const conflicts = detectOverrideConflicts(o, appointments);
					if (conflicts.length && !confirm) return { override: null, conflicts };
					const override = { ...o, id: newId() };
					s.overrides.push(override);
					return { override, conflicts };
				},
				true,
			),
		removeOverride: (id) =>
			withState(
				ctx.can('booking.manage') ? 'booking.manage' : 'calendar.write',
				(s, _t, actor) => {
					const o = s.overrides.find((x) => x.id === id);
					if (!o || (!ctx.can('booking.manage') && o.userId !== actor)) throw missing();
					s.overrides = s.overrides.filter((x) => x.id !== id);
				},
				true,
			),
		importHolidays: (canton, year) =>
			withState(
				'booking.manage',
				(s) => {
					for (const h of swissPublicHolidays(canton, year))
						if (!s.overrides.some((x) => x.kind === 'public_holiday' && x.startsOn === h.date))
							s.overrides.push({
								id: newId(),
								kind: 'public_holiday',
								startsOn: h.date,
								endsOn: h.date,
								userId: null,
								startMinute: null,
								endMinute: null,
								label: h.label,
							});
				},
				true,
			),
		inbox: () => withState('booking.manage', (s) => s.inbox),
		decide: (id, approve) =>
			withState(
				'booking.manage',
				(s, t) => {
					if (!s.inbox.some((x) => x.appointmentId === id)) throw missing();
					const appointment = db.table('appointments').find((x) => x.id === id && x.tenantId === t);
					if (appointment) {
						appointment.status = approve ? 'confirmed' : 'cancelled';
						appointment.revision++;
						db.touch('appointments');
					}
					s.inbox = s.inbox.filter((x) => x.appointmentId !== id);
				},
				true,
			),
	};
}
