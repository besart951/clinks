import type { XlsxSheet } from '../export/xlsx.ts';
import type { PeriodRange } from '@clinks/domain/insights';
import type { InsightReport } from './report.ts';
import { receivableLabels } from './labels.ts';

export function insightSheets(
	report: InsightReport,
	t: (key: string) => string,
	label: (range: PeriodRange) => string,
): XlsxSheet[] {
	if (!report.ready) return [];
	const sheets: XlsxSheet[] = [];
	const francs = (rappen: number) => rappen / 100;

	if (report.access.finance)
		sheets.push(
			{
				name: t('ui.ws.insights.revenue_title'),
				columns: [
					{ label: t('ui.ws.insights.col_period'), width: 22 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: report.series.map((p) => [label(p.range), francs(p.amount)]),
			},
			{
				name: t('ui.ws.insights.receivables_title'),
				columns: [
					{ label: t('ui.ws.insights.col_age'), width: 18 },
					{ label: t('ui.ws.insights.col_count'), width: 10 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: report.receivables.map((b) => [t(receivableLabels[b.bucket]), b.count, francs(b.amount)]),
			},
			{
				name: t('ui.ws.insights.overdue_title'),
				columns: [
					{ label: t('ui.ws.insights.col_invoice'), width: 14 },
					{ label: t('ui.ws.insights.col_party'), width: 28 },
					{ label: t('ui.ws.insights.col_days'), width: 10 },
					{ label: t('ui.ws.insights.col_amount'), width: 14 },
				],
				rows: report.overdue.map((o) => [o.invoice.number, o.name, o.days, francs(o.balance)]),
			},
		);
	if (report.access.team)
		sheets.push({
			name: t('ui.ws.insights.utilization_title'),
			columns: [
				{ label: t('ui.ws.insights.col_person'), width: 24 },
				{ label: t('ui.ws.insights.col_care'), width: 14 },
				{ label: t('ui.ws.insights.col_worked'), width: 14 },
				{ label: t('ui.ws.insights.col_ratio'), width: 12 },
			],
			rows: report.utilization.map((u) => [
				u.person.name,
				u.care / 60,
				u.worked / 60,
				u.ratio === null ? null : Math.round(u.ratio * 100),
			]),
		});
	return sheets;
}
