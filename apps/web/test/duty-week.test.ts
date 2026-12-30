import { expect, test } from 'vitest';
import { createSeed } from '../src/lib/demo/seed.ts';
import { demoWeek } from '../src/lib/demo/spitex/duty-week.ts';
import { mockDatabase } from '../src/lib/demo/database.ts';
import { stamp } from '../src/lib/data/database.ts';
import { eligibleTeam } from '../src/lib/demo/spitex/planning-team.ts';
import { newId } from '@clinks/domain/ids';
import type { VacationRequest } from '@clinks/domain/vacations';

test('approved leave blocks the duty week of the demo, a request does not', () => {
	const db = mockDatabase({
		storage: null,
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => ({ minLatency: 0, maxLatency: 0, failureRate: 0, offline: false }),
		localize: (key) => key,
	});
	const tenant = db.table('tenants').find((t) => eligibleTeam(db, t.id).length > 0)!;
	const userId = eligibleTeam(db, tenant.id)[0] as VacationRequest['userId'];
	const request = stamp<VacationRequest>({
		id: newId(),
		tenantId: tenant.id,
		userId,
		startsOn: '2027-06-08',
		endsOn: '2027-06-08',
		startsPm: true,
		endsAm: false,
		note: '',
		status: 'pending',
		reason: '',
		decidedBy: null,
		decidedAt: null,
	});
	db.table('vacationRequests').push(request);
	const tuesday = () => demoWeek(db, tenant.id, '2027-06-07').people.find((p) => p.userId === userId)!.days[1];
	expect(tuesday().absence).toBe('none');
	request.status = 'approved';
	expect(tuesday()).toMatchObject({ absence: 'half', blockedHalf: 'pm' });
});
