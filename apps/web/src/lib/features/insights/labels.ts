import { addDays, isoWeek } from '@clinks/domain/dates';
import { type InsightPeriod, type PeriodRange, type ReceivableBucket } from '@clinks/domain/insights';
import { unreachable } from '@clinks/domain/unreachable';
import type { Workspace } from '../../workspace-context.ts';

export const receivableLabels = {
	up_to_30: 'ui.ws.insights.bucket_recent',
	up_to_60: 'ui.ws.insights.bucket_month',
	over_60: 'ui.ws.insights.bucket_older',
} as const satisfies Record<ReceivableBucket, string>;

export const periodLabels = {
	week: 'ui.ws.insights.period_week',
	month: 'ui.ws.insights.period_month',
	quarter: 'ui.ws.insights.period_quarter',
	year: 'ui.ws.insights.period_year',
} as const satisfies Record<InsightPeriod, string>;

export type InsightLabels = Pick<Workspace, 't'> & {
	readonly i18n: Pick<Workspace['i18n'], 'format'>;
};
export function periodLabel({ i18n, t }: InsightLabels, range: PeriodRange): string {
	switch (range.kind) {
		case 'week':
			return t('ui.ws.insights.period_week_label', {
				from: i18n.format(range.from, { day: 'numeric', month: 'numeric' }),
				to: i18n.format(addDays(range.to, -1), { day: 'numeric', month: 'numeric', year: 'numeric' }),
			});
		case 'month':
			return i18n.format(range.from, { month: 'long', year: 'numeric' });
		case 'quarter':
			return t('ui.ws.insights.period_quarter_label', {
				quarter: Math.floor(Number(range.from.slice(5, 7)) / 3) + 1,
				year: range.from.slice(0, 4),
			});
		case 'year':
			return range.from.slice(0, 4);
		default:
			return unreachable(range.kind);
	}
}
export function shortLabel({ t, i18n }: InsightLabels, range: PeriodRange): string {
	switch (range.kind) {
		case 'week':
			return t('ui.ws.time.week', { number: isoWeek(range.from) });
		case 'month':
			return i18n.format(range.from, { month: 'short' });
		case 'quarter':
			return `Q${Math.floor(Number(range.from.slice(5, 7)) / 3) + 1}`;
		case 'year':
			return range.from.slice(0, 4);
		default:
			return unreachable(range.kind);
	}
}
