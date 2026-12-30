import { expect, it, vi } from 'vitest';
import { emptyAddress } from '@clinks/domain/address';
import { dashboardRows } from '../src/lib/features/dashboard/queries.ts';
import { dashboardSummary } from '../src/lib/features/dashboard/summary.ts';
import { reportSource } from './support/report.ts';

function dashboard() {
	const { env, source, user } = reportSource();
	const { db, context } = env;
	const visit = db
		.table('appointments')
		.find((row) => row.tenantId === context.tenantId() && row.partyId && row.kind === 'spitex')!;
	const now = new Date(visit.start);
	return { env, source, visit, user, now };
}

it('queries appointments only once and summarizes immutable repository results without sorting them in place', async () => {
	const { source, now } = dashboard();
	const list = vi.spyOn(source.api.appointments, 'list');
	const rows = await dashboardRows(source, now);
	expect(list).toHaveBeenCalledOnce();
	expect(rows.appointments.length).toBeGreaterThan(0);
	Object.freeze(rows.appointments);
	Object.freeze(rows.activity);
	Object.freeze(rows.tasks);
	const report = dashboardSummary(rows);
	expect(report.activity.length).toBeLessThanOrEqual(8);
	expect(report.setup.map((s) => s.key)).toContain('appointment');
});
it('uses released visits and client names without opening the calendar or the contact directory', async () => {
	const { source, now, visit, user } = dashboard();
	const list = vi.spyOn(source.api.appointments, 'list');
	const directory = vi.spyOn(source.api.parties, 'list');
	source.session.can = (p) => p === 'spitex.own.read';
	const planned = { ...visit, assigneeId: user.id, status: 'confirmed' as const };
	vi.spyOn(source.api, 'myVisits').mockResolvedValue({
		clients: [
			{
				id: visit.partyId!,
				tenantId: visit.tenantId,
				displayName: 'Test',
				kind: 'person',
				phone: '',
				address: emptyAddress(),
			},
		],
		releases: [],
		careContacts: [],
		visits: [planned],
	});
	const report = dashboardSummary(await dashboardRows(source, now));
	expect(report.appointmentsToday).toEqual([planned]);
	expect(report.names.get(visit.partyId!)).toEqual('Test');
	expect(list).not.toHaveBeenCalled();
	expect(directory).not.toHaveBeenCalled();
});
it('does not load the team calendar when the only accessible calendar view is the task board', async () => {
	const { source, now } = dashboard();
	const list = vi.spyOn(source.api.appointments, 'list');
	source.session.can = (p) => p === 'planner.read';
	await dashboardRows(source, now);
	expect(list).not.toHaveBeenCalled();
});
it('discards a report when an optional query finishes in another workspace', async () => {
	const { source, env, now } = dashboard();
	vi.spyOn(source.api.audit, 'list').mockImplementation(async () => {
		await Promise.resolve();
		env.as('besi@stille.ch', 'Stille Physio');
		return [];
	});
	await expect(dashboardRows(source, now)).rejects.toMatchObject({ code: 'unauthorized' });
});
