import type { ReportDocument, ReportTable } from '@clinks/invoice-pdf/report';
import { formatAddress } from '@clinks/domain/address';
import { addDays, addMonths, isoWeek, minutesBetween, startOfWeek, toCalendarDate } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import { isReleased, toVisitParty, calendarDatesIn } from '@clinks/domain/spitex-release';
import {
	formatHours,
	hoursByPerson,
	hoursColumns,
	rangeWeeks,
	reportRange,
	reportVisits,
	visitTotals,
	type ReportRange,
	type ReportSpan,
	type ReportTemplate,
} from '@clinks/domain/spitex-report';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitParty, WeekRelease } from '@clinks/domain/care';
import type { CalendarDate } from '@clinks/domain/records';
import { loadPartyViews } from '../../data/parties.ts';
import { headingOf } from '../calendar/appointment-heading.ts';
import type { XlsxSheet } from '../export/xlsx.ts';
import { reportNames } from '../report-names.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** Who a printout is about: the people chosen, or everyone (open visits included). */
export interface ReportPerson {
	id: UserId;
	name: string;
}

/** Everything a printout is made from, loaded when it is printed. */
export interface ReportData {
	visits: Appointment[];
	clients: VisitParty[];
	people: ReportPerson[];
	releases: WeekRelease[];
}

/** The printout as chosen in the dialog. */
export interface ReportChoice {
	template: ReportTemplate;
	span: ReportSpan;
	anchor: CalendarDate;
	/** Null: everyone. */
	people: ReadonlySet<UserId> | null;
}

/**
 * Turns the plan into the four printouts. Pure apart from the translator and the formats, so it is tested
 * without the screen; `SpitexReportModel` loads the data and hands the result to the PDF and Excel writers.
 */
export class SpitexReportBuilder {
	readonly #workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	document(choice: ReportChoice, data: ReportData, organisation: string): ReportDocument {
		const t = this.#t;
		const range = reportRange(choice.span, choice.anchor);
		const visits = reportVisits(data.visits, range, choice.people);
		const people = this.#people(choice, data);
		const tables = {
			tour: () => this.#tour(visits, people, data),
			grid: () => this.#grid(visits, people, range, data, choice.people === null),
			client: () => this.#client(visits, data),
			hours: () => this.#hours(visits, people, choice.span, range),
		}[choice.template]();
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

	/** Both sheets use one snapshot and exactly the same selection. */
	sheets(choice: ReportChoice, data: ReportData): [XlsxSheet, XlsxSheet] {
		const t = this.#t;
		const range = reportRange(choice.span, choice.anchor);
		const notes = choice.template !== 'client';
		const visits = reportVisits(data.visits, range, choice.people);
		const staff = notes ? this.#people(choice, data).map((person) => person.id) : [];
		const totals = visitTotals(visits, staff);
		const namesById = new Map(data.people.map(({ id, name }) => [id, name.trim()]));
		for (const id of totals.keys()) if (id !== null && !namesById.has(id)) namesById.set(id, '');
		const open = t('ui.ws.spitex.report.open');
		const people = Array.from(namesById, ([id, name]) => ({
			id,
			name: (notes ? name : name.split(' ')[0]) || t('ui.ws.spitex.report.unknown'),
		}));
		const names = reportNames(people, open);
		const label = (id: UserId | null) => (id === null ? open : names.get(id)!);
		const localDate = calendarDatesIn(this.#workspace.session?.tenant?.timeZone ?? 'Europe/Zurich');
		const columns = [
			{ label: t('ui.ws.spitex.report.col.date'), width: 12 },
			{ label: t('ui.ws.spitex.report.col.weekday'), width: 6 },
			{ label: t('ui.ws.spitex.report.col.start'), width: 8 },
			{ label: t('ui.ws.spitex.report.col.end'), width: 8 },
			{ label: t('ui.ws.spitex.report.col.minutes'), width: 9 },
			{ label: t('ui.ws.spitex.report.col.person'), width: 33 },
			{ label: t('ui.ws.spitex.report.col.client'), width: 24 },
			{ label: t('ui.ws.spitex.report.col.address'), width: 32 },
			{ label: t('ui.ws.spitex.report.col.arrival'), width: 13 },
			{ label: t('ui.ws.spitex.report.col.service'), width: 20 },
			...(notes ? [{ label: t('ui.ws.spitex.report.col.notes'), width: 40 }] : []),
			{ label: t('ui.ws.spitex.report.publication'), width: 19 },
		];
		const rows = visits.map((visit) => {
			const client = this.#clientOf(visit, data);
			return [
				{ date: toCalendarDate(visit.start) },
				this.#workspace.i18n.format(toCalendarDate(visit.start), { weekday: 'short' }),
				visit.durationOnly && !visit.assigneeId ? '' : { time: this.#time(visit.start) },
				visit.durationOnly && !visit.assigneeId ? '' : { time: this.#time(visit.end) },
				minutesBetween(visit.start, visit.end),
				label(visit.assigneeId),
				client ? client.displayName : '',
				client ? formatAddress(client.address) : visit.location,
				visit.arrivalWindow ? `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}` : '',
				this.#service(visit),
				...(notes ? [visit.notes] : []),
				isReleased(data.releases, startOfWeek(localDate(visit.start)))
					? t('ui.ws.spitex.report.published')
					: t('ui.ws.spitex.report.unpublished'),
			];
		});
		return [
			{ name: t('ui.ws.spitex.report.sheet'), columns, rows },
			{
				name: t('ui.ws.spitex.report.comparison'),
				columns: [
					{ label: t('ui.ws.spitex.report.col.person'), width: 33 },
					{ label: t('ui.ws.time.from'), width: 15 },
					{ label: t('ui.ws.time.to'), width: 15 },
					{ label: t('ui.ws.spitex.report.sheet'), width: 15 },
					{ label: t('ui.ws.spitex.report.minutes_planned'), width: 23 },
				],
				rows: Array.from(totals, ([id, total]) => [
					label(id),
					{ date: range.from },
					{ date: range.to },
					total.count,
					total.minutes,
				]),
			},
		];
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

	#tour(visits: Appointment[], people: ReportPerson[], data: ReportData): ReportTable[] {
		const t = this.#t;
		return people.map((person) => {
			const own = visits.filter((visit) => visit.assigneeId === person.id);
			const minutes = own.reduce((sum, visit) => sum + minutesBetween(visit.start, visit.end), 0);
			return {
				heading: person.name,
				newPage: true,
				columns: [
					{ label: t('ui.ws.spitex.report.col.date'), width: 1.3 },
					{ label: t('ui.ws.spitex.report.col.time'), width: 1.2 },
					{ label: t('ui.ws.spitex.report.col.arrival'), width: 1.2 },
					{ label: t('ui.ws.spitex.report.col.client'), width: 2 },
					{ label: t('ui.ws.spitex.report.col.address'), width: 2.6 },
					{ label: t('ui.ws.spitex.report.col.service'), width: 1.6 },
					{ label: t('ui.ws.spitex.report.col.notes'), width: 3 },
				],
				rows: own.map((visit) => {
					const client = this.#clientOf(visit, data);
					const heading = headingOf(this.#workspace, visit, client?.displayName);
					return [
						this.#day(toCalendarDate(visit.start)),
						`${this.#time(visit.start)}–${this.#time(visit.end)}`,
						visit.arrivalWindow ? `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}` : '',
						client?.phone ? `${heading.name}\n${client.phone}` : heading.name,
						(client && formatAddress(client.address)) || visit.location,
						heading.detail ?? '',
						visit.notes,
					];
				}),
				total: ['', '', '', '', '', t('ui.ws.spitex.report.total'), formatHours(minutes)],
			};
		});
	}

	#grid(
		visits: Appointment[],
		people: ReportPerson[],
		range: ReportRange,
		data: ReportData,
		all: boolean,
	): ReportTable[] {
		const t = this.#t;
		// Open visits belong to nobody yet; they get a row of their own when everyone is printed.
		const rows: { id: UserId | null; name: string }[] = [
			...people,
			...(all ? [{ id: null, name: t('ui.ws.spitex.report.open') }] : []),
		];
		const weeks = rangeWeeks(range);
		return weeks.map((days) => ({
			heading: weeks.length > 1 ? t('ui.ws.spitex.report.week_heading', { week: isoWeek(days[0]) }) : undefined,
			columns: [
				{ label: t('ui.ws.spitex.report.col.person'), width: 1.4 },
				...days.map((day) => ({ label: this.#day(day), width: 1 })),
			],
			rows: rows.map((row) => [
				row.name,
				...days.map((day) =>
					visits
						.filter((visit) => visit.assigneeId === row.id && toCalendarDate(visit.start) === day)
						.map((visit) => {
							const client = this.#clientOf(visit, data);
							return `${visit.durationOnly && !visit.assigneeId ? t('ui.ws.tour.flex') : this.#time(visit.start)} ${client ? client.displayName : visit.title}`;
						})
						.join('\n'),
				),
			]),
		}));
	}

	#client(visits: Appointment[], data: ReportData): ReportTable[] {
		const t = this.#t;
		const clients = data.clients
			.filter((client) => visits.some((visit) => visit.partyId === client.id))
			.sort((left, right) => left.displayName.localeCompare(right.displayName, 'de'));
		return clients.map((client) => ({
			heading: `${client.displayName} · ${formatAddress(client.address)}`,
			newPage: true,
			columns: [
				{ label: t('ui.ws.spitex.report.col.date'), width: 1.6 },
				{ label: t('ui.ws.spitex.report.col.when'), width: 1.8 },
				{ label: t('ui.ws.spitex.report.col.person'), width: 1.6 },
				{ label: t('ui.ws.spitex.report.col.service'), width: 1.8 },
			],
			rows: visits
				.filter((visit) => visit.partyId === client.id)
				.map((visit) => [
					this.#day(toCalendarDate(visit.start)),
					// Clients wait for the arrival window, not for the minute the visit is planned.
					visit.arrivalWindow
						? t('ui.ws.spitex.report.between', { from: visit.arrivalWindow.from, to: visit.arrivalWindow.to })
						: visit.durationOnly && !visit.assigneeId
							? t('ui.ws.tour.flex')
							: this.#time(visit.start),
					// The first name is enough for the client; an open visit says it is not assigned yet.
					visit.assigneeId ? (this.#personName(visit, data).split(' ')[0] ?? '') : t('ui.ws.spitex.report.open'),
					this.#service(visit),
				]),
		}));
	}

	#hours(visits: Appointment[], people: ReportPerson[], span: ReportSpan, range: ReportRange): ReportTable[] {
		const t = this.#t;
		const columns = hoursColumns(span, range);
		const rows = hoursByPerson(
			visits,
			people.map((person) => person.id),
			columns,
		);
		const sums = columns.map((_, index) => rows.reduce((sum, row) => sum + row.minutes[index], 0));
		return [
			{
				columns: [
					{ label: t('ui.ws.spitex.report.col.person'), width: 2 },
					...columns.map((column) => ({
						label: column.week ? t('ui.ws.spitex.report.week_heading', { week: column.week }) : this.#day(column.key),
						width: 1,
						align: 'right' as const,
					})),
					{ label: t('ui.ws.spitex.report.total'), width: 1, align: 'right' as const },
				],
				rows: rows.map((row) => [
					people.find((person) => person.id === row.personId)?.name ?? '',
					...row.minutes.map((minutes) => (minutes ? formatHours(minutes) : '–')),
					formatHours(row.total),
				]),
				total: [t('ui.ws.spitex.report.total'), ...sums.map(formatHours), formatHours(sums.reduce((a, b) => a + b, 0))],
			},
		];
	}

	#people(choice: ReportChoice, data: ReportData): ReportPerson[] {
		const people = choice.people;
		return data.people.filter((person) => people === null || people.has(person.id));
	}

	#clientOf(visit: Appointment, data: ReportData) {
		return data.clients.find((client) => client.id === visit.partyId) ?? null;
	}

	#personName(visit: Appointment, data: ReportData) {
		return data.people.find((person) => person.id === visit.assigneeId)?.name ?? '';
	}

	#service(visit: Appointment) {
		return visit.service ? this.#t(`ui.ws.spitex.service.${visit.service}`) : '';
	}

	#day(day: CalendarDate) {
		return this.#workspace.i18n.format(day, { weekday: 'short', day: 'numeric', month: 'numeric' });
	}

	#time(timestamp: string) {
		return this.#workspace.i18n.time(timestamp);
	}

	get #t() {
		return (key: string, params?: Record<string, string | number>) => this.#workspace.t(key, params);
	}
}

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
	readonly #workspace: Workspace;
	readonly #builder: SpitexReportBuilder;

	constructor(
		workspace: Workspace,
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
			const [{ renderReport }, { browserPdfAssets }] = await Promise.all([
				import('@clinks/invoice-pdf/report'),
				import('../../data/invoice-pdf-assets.ts'),
			]);
			const organisation = this.#workspace.session.tenant?.name ?? '';
			const bytes = await renderReport(this.#builder.document(choice, data, organisation), await browserPdfAssets());
			return new File([new Uint8Array(bytes)], `${name}.pdf`, { type: 'application/pdf' });
		});
	}

	async excel() {
		await this.#export(async (choice, data, name) => {
			const { xlsxWorkbook } = await import('../export/xlsx.ts');
			return new File([xlsxWorkbook(this.#builder.sheets(choice, data))], `${name}.xlsx`, {
				type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			});
		});
	}

	async #export(make: (choice: ReportChoice, data: ReportData, name: string) => Promise<File>) {
		this.busy = true;
		const me = this.#workspace.session.user?.id;
		const choice: ReportChoice = {
			template: this.template,
			span: this.span,
			anchor: this.anchor,
			people: this.own ? new Set(me ? [me] : []) : this.everyone ? null : new Set(this.chosen),
		};
		await this.#workspace.run(async () => {
			const range = reportRange(choice.span, choice.anchor);
			const data = await this.#load(range);
			// Plain characters only: browsers drop a file name with some typographic ones.
			const name = `${this.#workspace.t(`ui.ws.spitex.report.template.${choice.template}`)} ${
				range.from === range.to ? range.from : `${range.from}_${range.to}`
			}`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
			const file = await make(choice, data, name);
			this.#workspace.platform.files.save(file, file.name);
		});
		this.busy = false;
	}

	async #load(range: ReportRange): Promise<ReportData> {
		const api = this.#workspace.api;
		if (this.own) {
			const mine = await api.myVisits();
			const user = this.#workspace.session.user;
			return {
				visits: mine.visits,
				clients: mine.clients,
				releases: mine.releases,
				people: user ? [{ id: user.id, name: `${user.firstName} ${user.lastName}`.trim() }] : [],
			};
		}
		const [visits, parties, people, releases] = await Promise.all([
			api.appointments.list(
				(row) =>
					row.kind === 'spitex' && toCalendarDate(row.start) >= range.from && toCalendarDate(row.start) <= range.to,
			),
			loadPartyViews(this.#workspace),
			api.people(),
			api.weekReleases.list((row) => row.weekStart >= startOfWeek(range.from) && row.weekStart <= range.to),
		]);
		return {
			visits,
			clients: parties.map((view) => toVisitParty({ ...view.party, displayName: view.name }, view.aggregate)),
			people: people.map(({ id, name }) => ({ id, name })),
			releases,
		};
	}
}
