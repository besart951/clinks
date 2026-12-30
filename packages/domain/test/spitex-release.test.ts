import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { PartyId, PartyLinkId, TenantId, UserId } from '../src/shared/ids.ts';
import { permissionAreas, roleGrants, userPermissions } from '../src/tenancy/permissions.ts';
import {
	changedVisitRecipients,
	isReleased,
	myVisits,
	ownReleasedVisits,
	visitParty,
	visitWeek,
	type CareLink,
	type VisitLinkedParty,
} from '../src/spitex/spitex-release.ts';
import type { Appointment } from '../src/calendar/appointments.ts';
import type { VisitParty, WeekRelease } from '../src/spitex/care.ts';

const anna = 'anna' as UserId;
const beat = 'beat' as UserId;
const visit = (assigneeId: UserId | null, start = '2026-12-08T08:00:00.000Z') => ({
	kind: 'spitex' as const,
	assigneeId,
	start,
	end: '2026-12-08T08:45:00.000Z',
	status: 'planned' as const,
	location: '',
	partyId: null,
});

describe('releasing the Spitex plan', () => {
	it('puts a visit into the week of the tenant’s time zone', () => {
		assert.equal(visitWeek('2026-12-08T08:00:00.000Z', 'Europe/Zurich'), '2026-12-07');
		// Sunday 23:30 in Zurich is already Monday in Auckland and still Sunday in UTC.
		assert.equal(visitWeek('2026-12-06T22:30:00.000Z', 'Europe/Zurich'), '2026-11-30');
		assert.equal(visitWeek('2026-12-06T22:30:00.000Z', 'Pacific/Auckland'), '2026-12-07');
		// Monday 00:30 in Zurich is Sunday 23:30 UTC: the new week.
		assert.equal(visitWeek('2026-12-06T23:30:00.000Z', 'Europe/Zurich'), '2026-12-07');
		assert.equal(isReleased([{ weekStart: '2026-12-07' }], '2026-12-07'), true);
		assert.equal(isReleased([{ weekStart: '2026-12-07' }], '2026-12-14'), false);
	});

	it('tells the people whose released visits changed, and nobody about drafts', () => {
		const released = () => true;
		assert.deepEqual(changedVisitRecipients(null, visit(anna), released), [anna]);
		assert.deepEqual(changedVisitRecipients(visit(anna), null, released), [anna]);
		assert.deepEqual(changedVisitRecipients(visit(anna), visit(beat), released), [anna, beat]);
		assert.deepEqual(changedVisitRecipients(visit(anna), visit(anna, '2026-12-08T10:00:00.000Z'), released), [anna]);
		assert.deepEqual(changedVisitRecipients(visit(anna), visit(anna), released), []);
		assert.deepEqual(changedVisitRecipients(visit(null), visit(null, '2026-12-09T08:00:00.000Z'), released), []);
		assert.deepEqual(
			changedVisitRecipients(visit(anna), visit(beat), () => false),
			[],
		);
		// Moved out of a released week: the person loses the visit and hears about it.
		const moved = visit(anna, '2026-12-15T08:00:00.000Z');
		assert.deepEqual(
			changedVisitRecipients(visit(anna), moved, (start) => start < '2026-12-14'),
			[anna],
		);
		assert.deepEqual(changedVisitRecipients({ ...visit(anna), kind: 'meeting' }, null, released), []);
	});

	it('gives a person their own visits of released weeks and the bare client', () => {
		const rows = [
			visit(anna, '2026-12-09T08:00:00.000Z'),
			visit(anna, '2026-12-08T08:00:00.000Z'),
			visit(beat),
			visit(anna, '2026-12-15T08:00:00.000Z'),
			{ ...visit(anna), kind: 'meeting' as const },
		];
		const own = ownReleasedVisits(rows, anna, [{ weekStart: '2026-12-07' }], (start) =>
			visitWeek(start, 'Europe/Zurich'),
		);
		assert.deepEqual(
			own.map((row) => row.start),
			['2026-12-08T08:00:00.000Z', '2026-12-09T08:00:00.000Z'],
		);
		const party = {
			id: 'c' as PartyId,
			tenantId: 't' as TenantId,
			kind: 'person' as const,
			displayName: 'Lea Muster',
			phone: '032',
			address: { street: 'Weg', houseNumber: '1', zip: '2500', city: 'Biel' },
			notes: 'vertraulich',
			ahvNumber: '756',
		};
		assert.deepEqual(Object.keys(visitParty(party)).sort(), [
			'address',
			'displayName',
			'id',
			'kind',
			'phone',
			'tenantId',
		]);
	});

	it('gives staff the emergency contact and GP of the clients they visit, and nobody else’s', () => {
		const person = (id: string, displayName: string): VisitParty => ({
			id: id as PartyId,
			tenantId: 't' as TenantId,
			kind: 'person',
			displayName,
			phone: '',
			address: { street: '', houseNumber: '', zip: '', city: '' },
		});
		const linkedPerson = (id: string, displayName: string, phone = ''): VisitLinkedParty => ({
			id: id as PartyId,
			displayName,
			phone,
		});
		const link = (id: string, partyId: string, linkedPartyId: string, kind: CareLink['kind']): CareLink => ({
			id: id as PartyLinkId,
			partyId: partyId as PartyId,
			linkedPartyId: linkedPartyId as PartyId,
			kind,
		});
		const mine = { ...visit(anna), partyId: 'fritz' } as unknown as Appointment;
		const plan = myVisits(
			{
				appointments: [mine],
				clients: [person('fritz', 'Fritz Keller'), person('other', 'Olga Keller')],
				releases: [{ weekStart: '2026-12-07' } as WeekRelease],
				links: [
					link('1', 'fritz', 'ruth', 'emergency'),
					link('1', 'fritz', 'ruth', 'emergency'),
					link('2', 'other', 'ruth', 'emergency'),
					link('3', 'fritz', 'helsana', 'insurer'),
				],
				linked: [linkedPerson('ruth', 'Ruth Keller', '079 111 22 33'), linkedPerson('helsana', 'Helsana')],
			},
			anna,
			'Europe/Zurich',
		);
		assert.deepEqual(plan.careContacts, [
			{ id: '1', clientId: 'fritz', kind: 'emergency', name: 'Ruth Keller', phone: '079 111 22 33' },
		]);
	});

	it('groups the new permissions into their own areas and lets the whole plan include the own visits', () => {
		const areas = Object.fromEntries(permissionAreas().map((area) => [area.area, area]));
		assert.deepEqual(areas.spitex, { area: 'spitex', read: 'spitex.read', write: 'spitex.write' });
		assert.deepEqual(areas.spitex_own, { area: 'spitex_own', read: 'spitex.own.read', write: null });
		assert.deepEqual(areas.spitex_release, { area: 'spitex_release', read: null, write: 'spitex.release' });
		assert.deepEqual(areas.team, { area: 'team', read: null, write: 'team.manage' });
		assert.equal(roleGrants({ kind: 'custom', permissions: ['spitex.read'] }, 'spitex.own.read'), true);
		assert.equal(roleGrants({ kind: 'custom', permissions: ['spitex.own.read'] }, 'spitex.read'), false);
		assert.equal(roleGrants({ kind: 'custom', permissions: ['spitex.write'] }, 'spitex.release'), false);
		assert.equal(userPermissions.includes('spitex.release'), false);
	});
});
