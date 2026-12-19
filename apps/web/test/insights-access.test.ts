import { expect, it } from 'vitest';
import { moduleKeys, type Permission, type ModuleKey } from '@clinks/domain/modules';
import { insightAccess, allowedDetail, anchorDate } from '../src/lib/features/insights/access.ts';

function access(permissions: Permission[], modules: readonly ModuleKey[] = moduleKeys) {
	return insightAccess({ can: (key) => permissions.includes(key), hasModule: (key) => modules.includes(key) });
}
it('checks the module and each permission before permitting a detail link or a repository read', () => {
	const finance = access(['finance.read']);
	expect(finance.team).toBe(false);
	expect(finance.contacts).toBe(false);
	expect(allowedDetail('revenue', finance)).toBe('revenue');
	expect(allowedDetail('unbilled', finance)).toBeNull();
	expect(access(['finance.read', 'physio.read', 'calendar.read'], ['calendar', 'finance']).unbilled).toBe(false);
	expect(access(['finance.read', 'spitex.own.read', 'calendar.read']).unbilled).toBe(false);
	expect(access(['finance.read', 'physio.read', 'calendar.read']).unbilled).toBe(true);
	expect(access(['finance.read', 'spitex.read', 'calendar.read']).unbilled).toBe(true);
	expect(access(['finance.read'], ['calendar']).available).toBe(false);
	const team = access(['time.track', 'time.approve', 'calendar.read']);
	expect(team.available).toBe(true);
	expect(allowedDetail('team', team)).toBe('team');
	expect(allowedDetail('owed', team)).toBeNull();
	expect(allowedDetail('unknown', team)).toBeNull();
	expect(access(['time.track', 'calendar.read']).available).toBe(false);
	expect(access(['time.approve', 'calendar.read']).available).toBe(false);
	expect(access(['time.track', 'time.approve']).available).toBe(false);
});
it('accepts real calendar dates from a period link only', () => {
	expect(anchorDate('2024-02-29')).toBe('2024-02-29');
	for (const value of [null, '2026-02-29', '2026-11-31', '2026-13-06', '2026-1-1', '2026-10-14T10:00:00Z'])
		expect(anchorDate(value)).toBeNull();
});
