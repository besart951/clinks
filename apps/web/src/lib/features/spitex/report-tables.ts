import { formatAddress } from '@clinks/domain/address';
import { isoWeek, minutesBetween } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import {
	formatHours,
	hoursByPerson,
	hoursColumns,
	rangeWeeks,
	type ReportTemplate,
} from '@clinks/domain/spitex-report';
import type { ReportTable } from '@clinks/pdf/report';
import { headingOf } from '../calendar/appointment-heading.ts';
import { type PreparedReport } from './report-values.ts';

export function reportTables(view: PreparedReport) {
	return ({ tour, grid, client, hours } satisfies Record<ReportTemplate, (report: PreparedReport) => ReportTable[]>)[
		view.choice.template
	](view);
}

function tour(view: PreparedReport): ReportTable[] {
	const { visits, selected: people, t } = view;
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
				const client = view.clientOf(visit);
				const heading = headingOf(view, visit, client?.displayName);
				return [
					view.day(view.dayOf(visit.start)),
					`${view.time(visit.start)}–${view.time(visit.end)}`,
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

function grid(view: PreparedReport): ReportTable[] {
	const { visits, selected: people, t, range, choice } = view;
	// Open visits belong to nobody yet; they get a row of their own when everyone is printed.
	const rows: { id: UserId | null; name: string }[] = [
		...people,
		...(choice.people === null ? [{ id: null, name: t('ui.ws.spitex.report.open') }] : []),
	];
	const weeks = rangeWeeks(range);
	return weeks.map((days) => ({
		heading: weeks.length > 1 ? t('ui.ws.spitex.report.week_heading', { week: isoWeek(days[0]) }) : undefined,
		columns: [
			{ label: t('ui.ws.spitex.report.col.person'), width: 1.4 },
			...days.map((day) => ({ label: view.day(day), width: 1 })),
		],
		rows: rows.map((row) => [
			row.name,
			...days.map((day) =>
				visits
					.filter((visit) => visit.assigneeId === row.id && view.dayOf(visit.start) === day)
					.map((visit) => {
						const client = view.clientOf(visit);
						return `${visit.durationOnly && !visit.assigneeId ? t('ui.ws.tour.flex') : view.time(visit.start)} ${client ? client.displayName : visit.title}`;
					})
					.join('\n'),
			),
		]),
	}));
}

function client(view: PreparedReport): ReportTable[] {
	const { visits, data, t } = view;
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
				view.day(view.dayOf(visit.start)),
				// Clients wait for the arrival window, not for the minute the visit is planned.
				visit.arrivalWindow
					? t('ui.ws.spitex.report.between', { from: visit.arrivalWindow.from, to: visit.arrivalWindow.to })
					: visit.durationOnly && !visit.assigneeId
						? t('ui.ws.tour.flex')
						: view.time(visit.start),
				// The first name is enough for the client; an open visit says it is not assigned yet.
				visit.assigneeId ? (view.personName(visit).split(' ')[0] ?? '') : t('ui.ws.spitex.report.open'),
				view.service(visit),
			]),
	}));
}

function hours(view: PreparedReport): ReportTable[] {
	const {
		visits,
		selected: people,
		t,
		range,
		choice: { span },
	} = view;
	const columns = hoursColumns(span, range);
	const rows = hoursByPerson(
		visits,
		people.map((person) => person.id),
		columns,
		view.dayOf,
	);
	const sums = columns.map((_, index) => rows.reduce((sum, row) => sum + row.minutes[index], 0));
	return [
		{
			columns: [
				{ label: t('ui.ws.spitex.report.col.person'), width: 2 },
				...columns.map((column) => ({
					label: column.week ? t('ui.ws.spitex.report.week_heading', { week: column.week }) : view.day(column.key),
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
