import { page } from '$app/state';
import {
	insightPeriods,
	periodRange,
	shiftPeriod,
	type InsightPeriod,
	type PeriodRange,
} from '@clinks/domain/insights';
import type { CalendarDate } from '@clinks/domain/records';
import { routeQuery, setQuery } from '../../navigation.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { TenantDay, tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { allowedDetail, anchorDate, insightAccess, type InsightDetail } from './access.ts';
import { xlsxBlob } from '../export/xlsx.ts';
import { periodLabel, shortLabel, type InsightLabels } from './labels.ts';
import { currentRows, insightRows, type InsightData, type InsightSource } from './queries.ts';
import { InsightReport } from './report.ts';
import { insightSheets } from './workbook.ts';

type InsightsContext = Pick<Workspace, 'changes'> &
	InsightLabels &
	InsightSource & {
		readonly platform: Pick<Workspace['platform'], 'files'>;
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};

/** Keep the selected period in sync with the URL and the visible report. */
export class Insights {
	readonly resource: Resource<InsightData>;
	readonly day: TenantDay;
	readonly access = $derived.by(() => insightAccess(this.#workspace.session));
	readonly query = $derived(routeQuery(page.url));
	// Apply the selection synchronously. A fast second click or an export must see the same dates as the label.
	#selection = $state.raw<{ period: InsightPeriod; from: CalendarDate } | null>(null);
	readonly kind = $derived(
		this.#selection?.period ?? insightPeriods.find((value) => value === this.query.get('period')) ?? 'month',
	);
	readonly anchor = $derived(this.#selection?.from ?? anchorDate(this.query.get('from')));
	readonly detail = $derived(allowedDetail(this.query.get('detail'), this.access));
	#workspace: InsightsContext;

	constructor(workspace: InsightsContext) {
		this.#workspace = workspace;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(
			workspace.changes,
			['invoices', 'appointments', 'workBlocks', 'parties', 'partyRoles', 'users', 'memberships', 'roles'],
			() => insightRows(workspace),
		);
	}
	readonly report = $derived.by(
		() =>
			new InsightReport({
				access: this.access,
				range: this.range,
				today: this.day.value,
				instant: this.day.instant,
				zone: tenantZone(this.#workspace.session),
				data: currentRows(this.#workspace, this.resource.data),
				unknown: this.#workspace.t('ui.ws.insights.unassigned'),
			}),
	);
	get range(): PeriodRange {
		return periodRange(this.kind, this.anchor ?? this.day.value);
	}

	shift(steps: number) {
		void this.#select(this.kind, shiftPeriod(this.range, steps).from);
	}
	period(kind: InsightPeriod) {
		void this.#select(kind, this.anchor ?? this.day.value);
	}
	async #select(period: InsightPeriod, from: CalendarDate) {
		const selection = { period, from };
		this.#selection = selection;
		try {
			await setQuery(page.url, selection);
		} finally {
			if (this.#selection === selection) this.#selection = null;
		}
	}
	path(detail?: InsightDetail) {
		const query = new URLSearchParams({ period: this.kind, from: this.anchor ?? this.day.value });
		if (detail) query.set('detail', detail);
		return '/insights?' + query.toString();
	}

	label(range = this.range) {
		return periodLabel(this.#workspace, range);
	}
	shortLabel(range: PeriodRange) {
		return shortLabel(this.#workspace, range);
	}

	download() {
		const { t, platform } = this.#workspace;
		const sheets = insightSheets(this.report, t, (range) => this.label(range));
		if (!sheets.length) return;
		const name = `${t('ui.ws.insights.file')}-${this.range.from}.xlsx`;

		platform.files.save(xlsxBlob(sheets), name);
	}
}
