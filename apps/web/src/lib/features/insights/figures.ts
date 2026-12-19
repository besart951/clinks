import type { InsightDetail } from './access.ts';
import type { Insights } from './insights.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { workHours } from '../spitex/load.ts';

export type Figure = {
	key: InsightDetail;
	label: string;
	value: string;
	sub: string;
	tone?: 'warning' | 'default';
};

/** The link and its destination display the same figure and scope. */
export function figures(model: Insights, workspace: Workspace): Figure[] {
	const t = (key: string, params?: Record<string, string | number>) => workspace.t('ui.ws.insights.' + key, params);
	const money = (n: number) => workspace.i18n.money(n);
	const percent = (value: number) => workspace.i18n.percent(Math.round(value * 100) * 100);
	const rows: Figure[] = [];
	const today = workspace.i18n.date(model.day.value);
	if (model.access.finance) {
		const { comparison, change, current } = model.revenue;
		let sub = model.label();
		if (comparison)
			sub = comparison.provisional
				? t('provisional', { date: today })
				: t('comparison_hint', { amount: money(comparison.previous.amount) });
		else if (change !== null) sub = t('kpi_change', { change: (change > 0 ? '+' : '') + percent(change) });
		rows.push({
			key: 'revenue',
			label: t('kpi_revenue'),
			value: model.hasRevenue ? money(current) : '–',
			sub: model.hasRevenue ? sub : t('no_period'),
			tone: change !== null && change < 0 ? 'warning' : 'default',
		});
		const owed = model.receivables.reduce((sum, r) => sum + r.amount, 0);
		rows.push({
			key: 'owed',
			label: t('kpi_owed'),
			value: model.hasInvoices ? money(owed) : '–',
			sub: model.hasInvoices ? t('today_stock', { date: today }) : t('no_records'),
		});
	}
	if (model.showsTeam) {
		const { ratio, care, worked } = model.teamTotals;
		rows.push({
			key: 'team',
			label: t('kpi_utilization'),
			value: ratio === null ? '–' : percent(ratio),
			sub:
				ratio === null
					? t('missing_hours')
					: t('team_calculation', { care: workHours(care), hours: workHours(worked) }),
		});
	}
	if (model.access.unbilled) {
		const { count, estimate } = model.unbilled;
		rows.push({
			key: 'unbilled',
			label: t('kpi_unbilled'),
			value: !model.hasAppointments ? '–' : count === 1 ? t('single_visit') : t('kpi_unbilled_value', { count }),
			sub: model.hasAppointments ? t('estimate', { amount: money(estimate) }) : t('no_period'),
		});
	}
	return rows;
}
