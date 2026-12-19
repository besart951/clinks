import { describe, expect, it } from 'vitest';
import { SpitexReportBuilder, type ReportData } from '../src/lib/features/spitex/report.svelte';
import type { Workspace } from '../src/lib/workspace.svelte';

const workspace = {
	t: (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key),
	i18n: {
		format: (day: string) => day.slice(5),
		date: (day: string) => day,
		dateTime: () => 'now',
		time: (stamp: string) => stamp.slice(11, 16),
	},
} as unknown as Workspace;

const visit = (id: string, assigneeId: string | null, day: string, from: string, to: string, extra = {}) => ({
	id,
	kind: 'spitex',
	status: 'planned',
	assigneeId,
	partyId: 'meier',
	start: `${day}T${from}:00`,
	end: `${day}T${to}:00`,
	service: 'basic_care',
	arrivalWindow: { from, to: '09:00' },
	notes: 'Schlüssel im Briefkasten',
	location: '',
	title: 'Besuch',
	...extra,
});

const data = {
	visits: [
		visit('a', 'fatma', '2026-11-30', '08:00', '08:45'),
		visit('b', 'ruth', '2026-12-01', '10:00', '10:30'),
		visit('c', null, '2026-12-02', '11:00', '11:30'),
	],
	clients: [
		{
			id: 'meier',
			kind: 'person',
			displayName: 'Anna Meier',
			phone: '032 000 00 00',
			address: { street: 'Bahnhofstrasse', houseNumber: '5', zip: '2502', city: 'Biel', country: 'CH' },
		},
	],
	people: [
		{ id: 'fatma', name: 'Fatma Yilmaz' },
		{ id: 'ruth', name: 'Ruth Gerber' },
	],
	releases: [],
} as unknown as ReportData;

const builder = new SpitexReportBuilder(workspace);
const choice = (template: 'tour' | 'grid' | 'client' | 'hours', people: Set<string> | null = null) => ({
	template,
	span: 'week' as const,
	anchor: '2026-12-01',
	people: people as never,
});

describe('Spitex report builder', () => {
	it('makes one tour plan per person, each on its own page with the total', () => {
		const document = builder.document(choice('tour'), data, 'Spitex');
		expect(
			document.tables.map((table) => [table.heading, table.rows.length, table.newPage, table.total?.at(-1)]),
		).toEqual([
			['Fatma Yilmaz', 1, true, '0:45'],
			['Ruth Gerber', 1, true, '0:30'],
		]);
		expect(document.note).toBe('ui.ws.spitex.report.draft');
	});

	it('prints the selected day with the same activity as the visit card and a fallback location', () => {
		const day = { ...choice('tour', new Set(['ruth'])), span: 'day' as const };
		const [tour] = builder.document(day, data, 'Spitex').tables;
		expect(tour.heading).toBe('Ruth Gerber');
		expect(tour.rows).toHaveLength(1);
		expect(tour.rows[0].slice(3, 6)).toEqual([
			'Anna Meier\n032 000 00 00',
			'Bahnhofstrasse 5, 2502 Biel',
			'ui.ws.spitex.service.basic_care · Besuch',
		]);
		const noAddress = {
			...data,
			visits: data.visits.map((visit) => ({ ...visit, location: 'Treffpunkt Eingang Süd' })),
			clients: [],
		};
		expect(builder.document(day, noAddress, 'Spitex').tables[0].rows[0][4]).toBe('Treffpunkt Eingang Süd');
	});

	it('shows open visits in the team grid only when everyone is printed', () => {
		const everyone = builder.document(choice('grid'), data, 'Spitex').tables[0];
		expect(everyone.rows.map((row) => row[0])).toEqual(['Fatma Yilmaz', 'Ruth Gerber', 'ui.ws.spitex.report.open']);
		expect(everyone.rows[0][1]).toBe('08:00 Anna Meier');
		const fatma = builder.document(choice('grid', new Set(['fatma'])), data, 'Spitex').tables[0];
		expect(fatma.rows.map((row) => row[0])).toEqual(['Fatma Yilmaz']);
	});

	it('tells clients when someone comes, by first name, without notes', () => {
		const [meier] = builder.document(choice('client'), data, 'Spitex').tables;
		expect(meier.rows[0].slice(1, 3)).toEqual(['ui.ws.spitex.report.between{"from":"08:00","to":"09:00"}', 'Fatma']);
		expect(meier.rows[2][2]).toBe('ui.ws.spitex.report.open');
		expect(JSON.stringify(meier)).not.toContain('Schlüssel');
		expect(builder.sheet(choice('client'), data).columns.map((column) => column.label)).not.toContain(
			'ui.ws.spitex.report.col.notes',
		);
	});

	it('sums the hours per person and day', () => {
		const [hours] = builder.document(choice('hours'), data, 'Spitex').tables;
		expect(hours.rows.map((row) => [row[0], row.at(-1)])).toEqual([
			['Fatma Yilmaz', '0:45'],
			['Ruth Gerber', '0:30'],
		]);
		expect(hours.total?.at(-1)).toBe('1:15');
	});

	it('exports every visit as one filterable table row with real dates and times', () => {
		const sheet = builder.sheet(choice('tour'), data);
		expect(sheet.rows).toHaveLength(3);
		expect(sheet.rows[0].slice(0, 5)).toEqual([
			{ date: '2026-11-30' },
			'11-30',
			{ time: '08:00' },
			{ time: '08:45' },
			45,
		]);
	});
});
