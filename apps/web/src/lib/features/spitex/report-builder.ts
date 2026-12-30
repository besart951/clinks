import { isoWeek, startOfWeek } from '@clinks/domain/dates';
import { isReleased } from '@clinks/domain/spitex-release';
import { type ReportRange, type ReportSpan } from '@clinks/domain/spitex-report';
import type { ReportDocument } from '@clinks/pdf/report';
import { reportTables } from './report-tables.ts';
import { type ReportBuilderContext, type ReportChoice, type ReportData, prepareReport } from './report-values.ts';
import { reportSheets } from './report-workbook.ts';

/**
 * Turns the plan into the four printouts. Pure apart from the translator and the formats, so it is tested
 * without the screen; `SpitexReportModel` loads the data and hands the result to the PDF and Excel writers.
 */
export class SpitexReportBuilder {
	readonly #workspace: ReportBuilderContext;

	constructor(workspace: ReportBuilderContext) {
		this.#workspace = workspace;
	}

	document(choice: ReportChoice, data: ReportData, organisation: string): ReportDocument {
		const t = this.#t;

		const view = prepareReport(this.#workspace, choice, data);
		const { range } = view;
		const tables = reportTables(view);
		const unreleased = range.days.some((day) => !isReleased(data.releases, startOfWeek(day)));
		return {
			organisation,
			title: t(`ui.ws.spitex.report.template.${choice.template}`),
			subtitle: this.period(choice.span, range),
			note: unreleased && choice.template !== 'hours' ? t('ui.ws.spitex.report.draft') : undefined,
			// Wide tables (many columns) go across the page; the plan per client stays upright, as a letter.
			landscape: choice.template !== 'client' && !(choice.template === 'hours' && choice.span === 'day'),
			tables,
			empty: t('ui.ws.spitex.report.empty'),
			printed: t('ui.ws.spitex.report.printed', { date: this.#workspace.i18n.dateTime(new Date().toISOString()) }),
			page: (page, pages) => t('ui.ws.spitex.report.page', { page, pages }),
		};
	}

	sheets(choice: ReportChoice, data: ReportData) {
		return reportSheets(prepareReport(this.#workspace, choice, data));
	}

	/** «Montag, 30. November 2026», «KW 49 · 30.11.–6.12.2026» or «Dezember 2026». */
	period(span: ReportSpan, range: ReportRange): string {
		const i18n = this.#workspace.i18n;
		if (span === 'day')
			return i18n.format(range.from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
		if (span === 'month') return i18n.format(range.from, { month: 'long', year: 'numeric' });
		return this.#t('ui.ws.spitex.report.week', {
			week: isoWeek(range.from),
			from: i18n.format(range.from, { day: 'numeric', month: 'numeric' }),
			to: i18n.date(range.to),
		});
	}

	get #t() {
		return (key: string, params?: Record<string, string | number>) => this.#workspace.t(key, params);
	}
}
