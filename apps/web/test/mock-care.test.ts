import { newId } from '@clinks/domain/ids';
import { describe, expect, it, vi } from 'vitest';
import { CareOrders } from '../src/lib/features/care/care-orders.svelte.ts';
import { CareMonths } from '../src/lib/features/care/care-months.svelte.ts';
import { proposeRenewal } from '../src/lib/features/care/order-draft.ts';
import { VisitReports, mayReviewReports } from '../src/lib/features/care/visit-reports.svelte.ts';
import { VisitServices } from '../src/lib/features/care/visit-services.svelte.ts';
import { setup } from './support/demo.ts';

function careWorkspace() {
	const { db, api, context, as } = setup();
	const user = as('besi@stille.ch', 'Stille Spitex Seeland');
	const tenant = db.table('tenants').find((t) => t.id === context.tenantId())!;
	const workspace = { changes: db, api, session: { tenant, user, can: context.can } };
	return { workspace, db, api, tenant, user };
}

function recordedVisit() {
	const care = careWorkspace();
	const line = care.db.table('visitServices').find((s) => s.tenantId === care.tenant.id)!;
	const visit = care.db.table('appointments').find((v) => v.id === line.appointmentId)!;
	return { ...care, line, visit };
}

describe('Spitex care', () => {
	it('reads just the orders when opening the order card', async () => {
		const { workspace, db, api, tenant } = careWorkspace();
		const order = db.table('careOrders').find((o) => o.tenantId === tenant.id)!;
		const services = vi.spyOn(api.visitServices, 'list');
		const months = vi.spyOn(api.careMonths, 'list');
		const card = new CareOrders(workspace, order.partyId);
		await card.resource.reload();
		expect(card.resource.value.orders.map((o) => o.id)).toContain(order.id);
		expect(services).not.toHaveBeenCalled();
		expect(months).not.toHaveBeenCalled();
	});

	it('keeps a visit without a client empty and restricts service lines to the selected visit', async () => {
		const { workspace, db, api, tenant, line, visit } = recordedVisit();
		const other = db.table('appointments').find((v) => v.tenantId === tenant.id && v.id !== visit.id)!;
		const read = vi.spyOn(api.visitServices, 'list');
		const blank = new VisitServices(workspace, { ...visit, partyId: null });
		await blank.resource.reload();
		expect(read).not.toHaveBeenCalled();
		expect(blank.resource.value).toEqual({ orders: [], services: [], months: [] });
		db.replace('visitServices', [line, { ...line, id: newId<typeof line.id>(), appointmentId: other.id }]);
		const selected = new VisitServices(workspace, visit);
		await selected.resource.reload();
		expect(selected.resource.value.services).toEqual([line]);
	});

	it.each([
		['2026-11-15T08:00:00Z', '2026-11-10', '2026-11-20', true],
		['2026-11-15T08:00:00Z', '2026-12-01', '2026-12-31', false],
		['2026-10-31T23:30:00Z', '2026-11-01', '2026-11-01', true],
	] as const)(
		'keeps visit, monthly overview and demo close in sync at %s for %s',
		async (start, validFrom, validUntil, covered) => {
			const { workspace, db, api, line: service, visit } = recordedVisit();
			const order = db.table('careOrders').find((o) => o.partyId === service.partyId)!;
			visit.start = start;
			service.minutes = 20;
			service.category = 'b';
			order.validFrom = validFrom;
			order.validUntil = validUntil;
			order.items = [{ id: 'b1', category: 'b', activity: service.activity, minutesPerMonth: 60 }];
			db.replace('visitServices', [service]);
			const months = new CareMonths(workspace);
			months.month = '2026-11-01';
			const visitServices = new VisitServices(workspace, visit);
			await Promise.all([months.resource.reload(), visitServices.resource.reload()]);
			expect(visitServices.order?.id).toBe(covered ? order.id : undefined);
			const [row] = months.rows;
			expect(row.recorded.b).toBe(20);
			expect(row.ordered.b).toBe(covered ? 60 : 0);
			expect(row.needsReason).toBe(!covered);
			if (!covered)
				await expect(months.close(row, ' ')).rejects.toMatchObject({ serverCode: 'error.ws.care.reason_required' });
			await months.close(row, covered ? '' : 'Keine Verordnung');
			await visitServices.resource.reload();
			expect(visitServices.locked).toBe(true);
			await expect(api.visitServices.remove(service.id)).rejects.toMatchObject({
				serverCode: 'error.ws.care.month_closed',
			});
		},
	);

	it('does not let a draft renewal reassign a visit in an already closed month', async () => {
		const { db, api, line: service, visit } = recordedVisit();
		const order = db.table('careOrders').find((o) => o.partyId === service.partyId)!;
		visit.start = '2026-11-14T23:10:00Z';
		order.validFrom = '2026-11-01';
		order.validUntil = '2026-11-15';
		db.replace('visitServices', [service]);
		db.replace('careOrders', [order]);
		db.replace('careMonths', []);
		await api.careMonths.create({
			partyId: order.partyId,
			month: '2026-11-01',
			reason: 'Geprüft',
			releasedAt: null,
			releasedBy: null,
		});
		const proposed = proposeRenewal(order);
		expect(proposed.validFrom).toBe('2026-11-16');
		expect(proposed.validUntil).toBe('');
		expect(proposed.assessedOn).toBeNull();
		expect(proposed.diagnoses).toBe('');
		expect(proposed.doctor).toBe(order.doctor);
		expect(proposed.items.map((o) => o.id)).not.toEqual(order.items.map((o) => o.id));
		const input = { ...proposed, validUntil: '2027-02-15', partyId: order.partyId, referrerPartyId: null };
		await expect(api.careOrders.create({ ...input, validFrom: '2026-11-15' })).rejects.toMatchObject({
			serverCode: 'error.ws.care.month_closed',
		});
		const next = await api.careOrders.create(input);
		expect(next.id).not.toBe(order.id);
		expect(db.table('careOrders')).toHaveLength(2);
		await expect(api.careOrders.remove(order.id)).rejects.toMatchObject({ serverCode: 'error.ws.care.month_closed' });
		expect(db.table('careOrders')).toContainEqual(order);
	});

	it('waits for full report access, the initial sync and the actual notes before showing gaps', async () => {
		expect(mayReviewReports(true, null)).toBe(true);
		expect(mayReviewReports(true, { lastSyncedAt: null })).toBe(false);
		expect(mayReviewReports(false, { lastSyncedAt: new Date() })).toBe(false);
		const { workspace, db, user, visit } = recordedVisit();
		db.replace('appointments', [{ ...visit, start: '2026-10-31T23:20:00Z' }]);
		db.replace('notes', []);
		const months = new CareMonths(workspace);
		months.month = '2026-11-01';
		await months.resource.reload();
		expect(months.missing).toHaveLength(0);
		const reports = new VisitReports(workspace, months);
		expect(reports.rows).toHaveLength(0);
		const disconnect = reports.source.connect();
		try {
			await expect.poll(() => reports.rows.length).toBe(1);
			const [entry] = reports.rows;
			expect(await reports.append(entry, '    ')).toBe(false);
			expect(await reports.append(entry, '  Stabil  ')).toBe(true);
			await expect.poll(() => reports.rows.length).toBe(0);
			const [saved] = db.table('notes');
			expect(saved).toMatchObject({
				kind: 'spitex',
				partyId: visit.partyId,
				appointmentId: visit.id,
				authorId: user.id,
				date: '2026-11-01',
				assessment: 'Stabil',
			});
			expect(await reports.append(entry, 'Duplicate')).toBe(false);
			expect(months.missing).toHaveLength(0);
		} finally {
			disconnect();
		}
	});

	it('recomputes missing records on sync, removal and month closure even without a billing row', async () => {
		const { workspace, db, line, visit } = recordedVisit();
		const months = new CareMonths(workspace);
		months.month = '2026-11-01';
		db.replace('appointments', [{ ...visit, start: '2026-11-01T07:30:00Z' }]);
		db.replace('visitServices', []);
		const disconnect = months.resource.connect();
		try {
			await expect.poll(() => months.missing.length).toBe(1);
			expect(months.rows).toHaveLength(0);
			expect(months.missing[0].closed).toBe(false);
			db.merge({ visitServices: [line] });
			await expect.poll(() => months.missing.length).toBe(0);
			await months.close(months.rows[0], 'Abschluss');
			db.replace('visitServices', []);
			db.touch('visitServices');
			await expect.poll(() => months.missing[0]?.closed).toBe(true);
			db.replace('parties', []);
			db.touch('parties');
			await expect.poll(() => months.missing.length).toBe(0);
		} finally {
			disconnect();
		}
	});
});
