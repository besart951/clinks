import { klvCategories } from '@clinks/domain/care-services';
import type { CalendarDate } from '@clinks/domain/records';
import type { Workspace } from '../../workspace-context.ts';
import { xlsxBlob, type XlsxSheet } from '../export/xlsx.ts';
import type { ClientMonthRow } from './care-months.svelte.ts';

type MonthExportContext = Pick<Workspace, 't'> & {
	readonly platform: Pick<Workspace['platform'], 'files'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
	readonly sync: Pick<NonNullable<Workspace['sync']>, 'lastSyncedAt'> | null;
};

const filters = {
	all: 'ui.ws.care.all_clients',
	open: 'ui.ws.care.status_open',
	closed: 'ui.ws.care.status_closed',
} as const;
export type MonthFilter = keyof typeof filters;

interface MonthView {
	month: CalendarDate;
	filter: MonthFilter;
	rows: readonly ClientMonthRow[];
	/** The number shown in the current view, in Rappen. */
	amount: number;
	ready: boolean;
}

type ExportAccess = {
	session: Pick<Workspace['session'], 'hasModule' | 'can'>;
	sync: Pick<NonNullable<Workspace['sync']>, 'lastSyncedAt'> | null;
};

/** A named billing list uses the same permission as the monthly approval. */
export function canExportMonth({ session, sync }: ExportAccess, view: MonthView) {
	return (
		view.ready &&
		view.rows.length > 0 &&
		(!sync || !!sync.lastSyncedAt) &&
		session.hasModule('spitex') &&
		session.can('spitex.read') &&
		session.can('spitex.release')
	);
}

export function monthWorkbook(t: Workspace['t'], view: MonthView) {
	const month = view.month.slice(0, 7);
	const filter = t(filters[view.filter]);
	const monthColumn = { label: t('ui.ws.care.export_month'), width: 13 };
	const visitColumn = { label: t('ui.ws.care.col_visits'), width: 12 };
	const statusColumn = { label: t('ui.ws.care.close_filter'), width: 22 };
	const cases: XlsxSheet = {
		name: t('ui.ws.care.export_cases'),
		columns: [
			monthColumn,
			{ label: t('ui.ws.care.col_client'), width: 32 },
			visitColumn,
			...klvCategories.flatMap((key) => {
				const category = key.toUpperCase();
				return [
					{ label: t('ui.ws.care.export_ordered', { category }), width: 18 },
					{ label: t('ui.ws.care.export_recorded', { category }), width: 18 },
					{ label: t('ui.ws.care.export_remaining', { category }), width: 18 },
				];
			}),
			{ label: t('ui.ws.care.export_delta'), width: 20 },
			{ label: t('ui.ws.care.export_amount'), width: 18 },
			statusColumn,
			{ label: t('ui.ws.care.export_uncovered'), width: 30 },
		],
		rows: view.rows.map((row) => [
			month,
			row.name,
			row.visits,
			...klvCategories.flatMap((key) => {
				const value = row.budget.categories[key];
				return [value.remaining === null ? null : value.ordered, value.recorded, value.remaining];
			}),
			row.deviation === null ? null : Math.round(row.deviation * 10_000) / 100,
			row.amount / 100,
			t(row.closed ? filters.closed : filters.open),
			row.uncoveredVisits,
		]),
	};
	// Keep totals out of the filterable case table. The whole month rounds per category,
	// while the filtered list sums the rounded case amounts. Reconcile in integer Rappen.
	const sum = view.rows.reduce((n, row) => n + row.amount, 0);
	const summary: XlsxSheet = {
		name: t('ui.ws.care.export_totals'),
		columns: [
			monthColumn,
			statusColumn,
			{ label: t('ui.ws.care.export_cases'), width: 12 },
			visitColumn,
			...klvCategories.map((key) => ({
				label: t('ui.ws.care.export_recorded', { category: key.toUpperCase() }),
				width: 18,
			})),
			{ label: t('ui.ws.care.export_subtotal'), width: 25 },
			{ label: t('ui.ws.care.export_rounding'), width: 28 },
			{ label: t('ui.ws.care.export_total'), width: 27 },
		],
		rows: [
			[
				month,
				filter,
				view.rows.length,
				view.rows.reduce((n, row) => n + row.visits, 0),
				...klvCategories.map((key) => view.rows.reduce((n, row) => n + row.recorded[key], 0)),
				sum / 100,
				(view.amount - sum) / 100,
				view.amount / 100,
			],
		],
	};
	return { name: t('ui.ws.care.export_file', { month, filter }) + '.xlsx', sheets: [cases, summary] };
}

export function exportMonth(workspace: MonthExportContext, view: MonthView) {
	if (!canExportMonth(workspace, view)) return;
	const { name, sheets } = monthWorkbook(workspace.t.bind(workspace), view);
	workspace.platform.files.save(xlsxBlob(sheets), name);
}
