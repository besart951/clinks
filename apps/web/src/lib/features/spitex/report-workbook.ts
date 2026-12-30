import { formatAddress } from '@clinks/domain/address';
import { minutesBetween, startOfWeek } from '@clinks/domain/dates';
import type { UserId } from '@clinks/domain/ids';
import { isReleased } from '@clinks/domain/spitex-release';
import { visitTotals } from '@clinks/domain/spitex-report';
import type { XlsxSheet } from '../export/xlsx.ts';
import { reportNames } from '../report-names.ts';
import { type PreparedReport } from './report-values.ts';

/** Both sheets use one snapshot and exactly the same selection. */
export function reportSheets(view: PreparedReport): [XlsxSheet, XlsxSheet] {
	const { choice, visits, t, data, range } = view;
	const notes = choice.template !== 'client';
	const staff = notes ? view.selected.map((person) => person.id) : [];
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
		const client = view.clientOf(visit);
		const date = view.dayOf(visit.start);
		return [
			{ date },
			view.weekday(date),
			visit.durationOnly && !visit.assigneeId ? '' : { time: view.cellTime(visit.start) },
			visit.durationOnly && !visit.assigneeId ? '' : { time: view.cellTime(visit.end) },
			minutesBetween(visit.start, visit.end),
			label(visit.assigneeId),
			client ? client.displayName : '',
			client ? formatAddress(client.address) : visit.location,
			visit.arrivalWindow ? `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}` : '',
			view.service(visit),
			...(notes ? [visit.notes] : []),
			isReleased(data.releases, startOfWeek(date))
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
