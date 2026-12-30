import { expect, it, vi } from 'vitest';
import { periodRange } from '@clinks/domain/insights';
import { insightAccess } from '../src/lib/features/insights/access.ts';
import {
	currentRows,
	insightRows,
	type InsightSource,
	type InsightData,
} from '../src/lib/features/insights/queries.ts';
import { InsightReport } from '../src/lib/features/insights/report.ts';
import { insightSheets } from '../src/lib/features/insights/workbook.ts';
import { reportSource } from './support/report.ts';

function report(source: InsightSource, data: InsightData) {
	const today = '2026-12-29';
	return new InsightReport({
		access: insightAccess(source.session),
		data: currentRows(source, data),
		today,
		instant: today + 'T08:15:00Z',
		zone: 'Europe/Zurich',
		range: periodRange('month', today),
		unknown: '?',
	});
}
function sheets(view: InsightReport) {
	return insightSheets(
		view,
		(key) => key.split('.').at(-1)!,
		(range) => range.from,
	);
}

it('reads financial data without contact or staff records and writes the same amounts to the workbook', async () => {
	const { source } = reportSource();
	source.session.can = (key) => key === 'finance.read';
	const restricted = [
		vi.spyOn(source.api.appointments, 'list'),
		vi.spyOn(source.api.workBlocks, 'list'),
		vi.spyOn(source.api.parties, 'list'),
		vi.spyOn(source.api.partyRoles, 'list'),
		vi.spyOn(source.api, 'people'),
	];
	const data = await insightRows(source);
	expect(data.invoices.length).toBeGreaterThan(0);
	for (const query of restricted) expect(query).not.toHaveBeenCalled();
	const view = report(source, data);
	const workbook = sheets(view);
	expect(workbook.map((sheet) => sheet.name)).toEqual(['revenue_title', 'receivables_title', 'overdue_title']);
	expect(workbook[0]!.rows).toEqual(view.series.map((point) => [point.range.from, point.amount / 100]));
	expect(view.overdue.every((row) => !row.name)).toBe(true);
});

it('restricts team reports to working hours and drops cached figures after a permission change', async () => {
	const { source } = reportSource();
	const data = await insightRows(source);
	expect(sheets(report(source, data))).toHaveLength(4);
	source.session.can = (key) => key === 'calendar.read' || key === 'time.approve' || key === 'time.track';
	const invoices = vi.spyOn(source.api.invoices, 'list');
	const view = report(source, data);
	expect(view.hasInvoices).toBe(false);
	expect(view.overdue).toEqual([]);
	expect(sheets(view).map((sheet) => sheet.name)).toEqual(['utilization_title']);
	await insightRows(source);
	expect(invoices).not.toHaveBeenCalled();
	source.session.can = () => false;
	expect(sheets(report(source, data))).toEqual([]);
});

it('invalidates both visible figures and downloads when changing workspace', async () => {
	const { source, env } = reportSource();
	const data = await insightRows(source);
	expect(report(source, data).hasInvoices).toBe(true);
	env.as('besi@stille.ch', 'Stille Physio');
	const view = report(source, data);
	expect(view.hasInvoices).toBe(false);
	expect(view.utilization).toEqual([]);
	expect(sheets(view)).toEqual([]);
});

it('rejects a late result when the active workspace changes during a query', async () => {
	const { source, env } = reportSource();
	source.session.can = (key) => key === 'finance.read';
	vi.spyOn(source.api.invoices, 'list').mockImplementation(async () => {
		await Promise.resolve();
		env.as('besi@stille.ch', 'Stille Physio');
		return [];
	});
	await expect(insightRows(source)).rejects.toMatchObject({ code: 'unauthorized' });
});
