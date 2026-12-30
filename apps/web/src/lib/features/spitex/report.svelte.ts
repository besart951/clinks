import { addDays, addMonths } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import { reportRange, type ReportSpan, type ReportTemplate } from '@clinks/domain/spitex-report';
import type { Workspace } from '../../workspace-context.ts';
import { exportDestination, type ExportHost } from '../export/destination.ts';
import { SpitexReportBuilder } from './report-builder.ts';
import { loadReport, type ReportReader } from './report-queries.ts';
import type { ReportBuilderContext } from './report-values.ts';
import { type ReportChoice, type ReportData } from './report-values.ts';

type ReportContext = ReportReader & ReportBuilderContext & ExportHost & Pick<Workspace, 'run'>;

/**
 * The «Drucken / Exportieren» dialog: printout, span and people, then a PDF or an Excel file. Planners print
 * anyone's plan; staff print their own plan from the weeks already released to them (`own`).
 */
export class SpitexReportModel {
	template = $state<ReportTemplate>('tour');
	span = $state<ReportSpan>('week');
	anchor = $state<CalendarDate>('2026-01-01');
	/** Everyone, or only the people in `chosen`. */
	everyone = $state(true);
	chosen = $state<UserId[]>([]);
	busy = $state(false);
	readonly own: boolean;
	readonly #workspace: ReportContext;
	readonly #builder: SpitexReportBuilder;

	constructor(
		workspace: ReportContext,
		options: { anchor: CalendarDate; span: ReportSpan; own: boolean; chosen?: UserId[] },
	) {
		this.#workspace = workspace;
		this.#builder = new SpitexReportBuilder(workspace);
		this.anchor = options.anchor;
		this.span = options.span;
		if (!options.own && options.chosen) {
			this.everyone = false;
			this.chosen = options.chosen;
		}
		this.own = options.own;
	}

	/** The span as the dialog shows it, e.g. «KW 49 · 30.11.–6.12.2026». */
	get period(): string {
		return this.#builder.period(this.span, reportRange(this.span, this.anchor));
	}

	get ready(): boolean {
		return this.own || this.everyone || this.chosen.length > 0;
	}

	/** One day, week or month earlier (`-1`) or later (`1`). */
	move(step: -1 | 1) {
		this.anchor =
			this.span === 'month'
				? addMonths(this.anchor, step)
				: addDays(this.anchor, this.span === 'week' ? 7 * step : step);
	}

	toggle(person: UserId) {
		this.chosen = this.chosen.includes(person) ? this.chosen.filter((id) => id !== person) : [...this.chosen, person];
	}

	async pdf() {
		await this.#export(async (choice, data, name) => {
			const organisation = this.#workspace.session.tenant?.name ?? '';
			const report = this.#builder.document(choice, data, organisation);
			const { reportFile } = await import('../../data/pdf/report.ts');
			return reportFile(report, `${name}.pdf`);
		});
	}

	async excel() {
		await this.#export(async (choice, data, name) => {
			const { xlsxFile } = await import('../export/xlsx.ts');
			return xlsxFile(this.#builder.sheets(choice, data), `${name}.xlsx`);
		});
	}

	async #export(make: (choice: ReportChoice, data: ReportData, name: string) => Promise<File>) {
		if (this.busy || !this.ready) return;
		this.busy = true;
		try {
			const me = this.#workspace.session.user?.id;
			const choice: ReportChoice = {
				template: this.template,
				span: this.span,
				anchor: this.anchor,
				people: this.own ? new Set(me ? [me] : []) : this.everyone ? null : new Set(this.chosen),
			};
			await this.#workspace.run(async () => {
				const range = reportRange(choice.span, choice.anchor);
				const destination = exportDestination(this.#workspace);
				const data = await loadReport(this.#workspace, this.own, range);
				destination.check();
				// Plain characters only: browsers drop a file name with some typographic ones.
				const name = `${this.#workspace.t(`ui.ws.spitex.report.template.${choice.template}`)} ${
					range.from === range.to ? range.from : `${range.from}_${range.to}`
				}`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
				const file = await make(choice, data, name);
				destination.save(file, file.name);
			});
		} finally {
			this.busy = false;
		}
	}
}
