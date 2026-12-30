import { describe, expect, it } from 'vitest';
import type { ReportData } from '../src/lib/features/spitex/report-values.ts';
import { SpitexReportBuilder } from '../src/lib/features/spitex/report-builder.ts';
import { xlsxWorkbook } from '../src/lib/features/export/xlsx';
import { reportNames } from '../src/lib/features/report-names';

const workspace = {
	t: (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key),
	i18n: {
		locale: 'de-CH' as const,
		format: (day: string) => day.slice(5),
		date: (day: string) => day,
		dateTime: () => 'now',
	},
	session: { tenant: null },
};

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
		expect(builder.sheets(choice('client'), data)[0].columns.map((column) => column.label)).not.toContain(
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
		const [sheet] = builder.sheets(choice('tour'), data);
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

describe('Spitex workbook', () => {
	for (const span of ['day', 'week', 'month'] as const) {
		for (const selected of [null, ['ruth'], ['fatma', 'ruth']]) {
			it('reconciles counts and minutes in ' + span + ' for ' + (selected ?? 'everyone'), () => {
				const spreadsheet = builder.sheets(
					{ ...choice('hours', selected && new Set(selected)), span },
					{
						...data,
						visits: [...data.visits, data.visits[0], { ...data.visits[1], id: data.visits[2].id, status: 'cancelled' }],
					},
				);
				const [detail, compare] = spreadsheet;
				const fatma = span === 'week' && selected?.length !== 1;
				expect(detail.rows.map((row) => row[5])).toEqual(fatma ? ['Fatma Yilmaz', 'Ruth Gerber'] : ['Ruth Gerber']);
				expect(compare.rows.map((row) => [row[0], row[3], row[4]])).toEqual([
					...(selected?.length === 1 ? [] : [['Fatma Yilmaz', fatma ? 1 : 0, fatma ? 45 : 0]]),
					['Ruth Gerber', 1, 30],
				]);
				const [from, to] =
					span === 'day'
						? ['2026-12-01', '2026-12-01']
						: span === 'week'
							? ['2026-11-30', '2026-12-06']
							: ['2026-12-01', '2026-12-31'];
				for (const row of compare.rows) expect(row.slice(1, 3)).toEqual([{ date: from }, { date: to }]);
			});
		}
	}
	it('numbers namesakes consistently, keeping open and missing staff separate', () => {
		const people = data.people.map((p) => ({ ...p, name: 'Alex Herr' })).reverse();
		const together = { ...data, people };
		const [detail, compare] = builder.sheets(choice('hours'), together);
		expect(detail.rows.map((row) => row[5])).toEqual(['Alex Herr (1)', 'Alex Herr (2)', 'ui.ws.spitex.report.open']);
		expect(compare.rows.map((row) => [row[0], row[3], row[4]])).toEqual([
			['Alex Herr (2)', 1, 30],
			['Alex Herr (1)', 1, 45],
			['ui.ws.spitex.report.open', 1, 30],
		]);
		const single = builder.sheets(choice('tour', new Set(['ruth'])), together);
		expect(single[1].rows.map((row) => row[0])).toEqual(['Alex Herr (2)']);
		const orphan = builder.sheets(choice('tour'), { ...data, people: [] })[1];
		expect(orphan.rows.map((row) => row[0])).toEqual([
			'ui.ws.spitex.report.unknown (1)',
			'ui.ws.spitex.report.unknown (2)',
			'ui.ws.spitex.report.open',
		]);
		expect([...reportNames([{ ...people[0], name: 'Open' }], 'Open').values()]).toEqual(['Open (1)']);
	});
	it('exports text literally, distinguishes draft weeks and leaves notes and unused staff out of client plans', () => {
		const d = {
			...data,
			visits: [{ ...data.visits[0], notes: '=1+2' }],
			releases: [{ weekStart: '2026-11-30' }] as ReportData['releases'],
		};
		const staff = builder.sheets(choice('hours'), d);
		expect(staff[0].rows[0].at(-1)).toBe('ui.ws.spitex.report.published');
		const text = new TextDecoder().decode(xlsxWorkbook(staff));
		expect(text).toContain('xml:space="preserve">=1+2</t>');
		expect(text).not.toContain('<f>');
		const client = builder.sheets(choice('client'), { ...d, releases: [] });
		expect(client[0].rows[0].at(-1)).toBe('ui.ws.spitex.report.unpublished');
		expect(client[1].rows.map((row) => row[0])).toEqual(['Fatma']);
		expect(JSON.stringify(client)).not.toMatch(/Yilmaz|Ruth|Gerber|=1[+]2|col.notes/);
	});
});

describe('one workspace day for selection, release and exports', () => {
	for (const locale of ['de-CH', 'en-US'] as const) {
		it('shows a Sunday evening visit stored on Monday UTC in ' + locale, () => {
			const model = new SpitexReportBuilder({
				...workspace,
				i18n: { ...workspace.i18n, locale },
				session: { tenant: { timeZone: 'America/New_York' } },
			});
			const sunday = { ...choice('tour'), span: 'day' as const, anchor: '2026-11-29' };
			const view = {
				...data,
				visits: [{ ...data.visits[0], start: '2026-11-30T00:15:00Z', end: '2026-11-30T01:00:00Z' }],
				releases: [{ weekStart: '2026-11-23' }],
			} as ReportData;
			const [details] = model.sheets(sunday, view);
			expect(details.rows[0]?.slice(0, 5)).toEqual([
				{ date: '2026-11-29' },
				'11-29',
				{ time: '19:15' },
				{ time: '20:00' },
				45,
			]);
			expect(details.rows[0].at(-1)).toBe('ui.ws.spitex.report.published');
			expect(model.sheets({ ...sunday, anchor: '2026-11-30' }, view)[0].rows).toHaveLength(0);
			const document = model.document(sunday, view, 'Test');
			expect(document.note).toBeUndefined();
			expect(document.tables[0].rows[0][0]).toBe('11-29');
			expect(document.tables[0].rows[0][1]).toContain(locale === 'en-US' ? '07:15' : '19:15');
			const hours = model.document({ ...sunday, template: 'hours' }, view, 'Test');
			expect(hours.tables[0].rows[0].at(-1)).toBe('0:45');
		});
	}
});
