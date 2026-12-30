import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { signBookingContract } from './booking-contract.ts';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { zurichDate } from '@clinks/domain/availability';
import type { BookingSettingsView, BookingTypeView, ConfirmedBooking } from '@clinks/contracts/booking';
import { bookingEdge } from './booking-edge.ts';
import { openDirectory } from './remote/navigation.ts';

type Api = <T>(method: string, path: string, options?: { body?: unknown; token?: string }) => Promise<T>;
type Fixtures = {
	api: Api;
	apiUrl: string;
	mailpit: string;
	codeFor: (email: string) => Promise<string>;
	practice: (email: string, name: string) => Promise<string>;
	signIn: (page: Page, email: string) => Promise<void>;
};

async function patient(view: Locator, email: string, codeFor: Fixtures['codeFor']) {
	await view.getByRole('button', { name: 'Weiter', exact: true }).click();
	for (const [name, value] of Object.entries({
		Vorname: 'Silja',
		Nachname: 'Buchungstest',
		'E-Mail-Adresse': email,
		'Telefonnummer mit Vorwahl': '+41790000000',
		Strasse: 'Testweg',
		Hausnummer: '12',
		Postleitzahl: '8001',
		Ort: 'Zürich',
	}))
		await view.getByRole('textbox', { name, exact: true }).fill(value);
	await view.getByLabel('Ich stimme der Datenschutzerklärung zu.').check();
	await view.getByLabel('Ich bestätige die Storno- und Ausfallregelung.').check();
	await view.getByRole('button', { name: 'Bestätigungscode anfordern' }).click();
	await expect(view.getByLabel('Sechsstelliger Bestätigungscode')).toBeVisible();
	await view.getByLabel('Sechsstelliger Bestätigungscode').fill(await codeFor(email));
	await view.getByRole('button', { name: 'Buchung bestätigen' }).click();
	await expect(view.getByRole('heading', { name: 'Termin verbindlich gebucht' })).toBeVisible();
}
async function calendarMail(mailpit: string, email: string, contractUrl: string) {
	await expect
		.poll(async () => {
			const search = await fetch(mailpit + '/api/v1/search?query=' + encodeURIComponent('to:' + email));
			const { messages } = (await search.json()) as { messages: { ID: string }[] };
			for (const m of messages) {
				const body = (await (await fetch(mailpit + '/api/v1/message/' + m.ID)).json()) as {
					Text: string;
					Attachments: { FileName: string }[];
				};
				if (body.Text.includes(contractUrl) && body.Attachments.some((a) => a.FileName.endsWith('.ics'))) return true;
			}
			return false;
		})
		.toBe(true);
}
async function accessibleCalendar(view: Locator) {
	const days = view.locator('button[data-date]');
	await expect(days.first()).toBeVisible();
	const size = await days.first().boundingBox();
	expect(size!.width).toBeGreaterThanOrEqual(44);
	expect(size!.height).toBeGreaterThanOrEqual(44);
	const result = await days.evaluateAll((items) => {
		function lum(css: string) {
			const c = css
				.match(/[\d.]+/g)!
				.slice(0, 3)
				.map((v) => {
					const s = Number(v) / 255;
					return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
				});
			return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
		}
		return {
			fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
			contrast: items.every((el) => {
				const c = getComputedStyle(el),
					fg = lum(c.color),
					bg = lum(c.backgroundColor);
				return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5;
			}),
		};
	});
	expect(result).toEqual({ fits: true, contrast: true });
}

async function expectBookedVisit(office: Page, visit: ConfirmedBooking['appointments'][number]) {
	const block = office.getByRole('grid').locator(`button[data-entry-id="${visit.appointmentId}"]`);
	await expect(block).toBeVisible({ timeout: 20_000 });
	await expect(block).toHaveAccessibleName(/Testserie/);
}

export function remoteBookingTests(f: Fixtures) {
	test(
		'a practice receives a verified patient series from its website and an embedded appointment',
		{ tag: '@booking' },
		async ({ browser, page: office }) => {
			test.setTimeout(180000);
			office.setDefaultTimeout(12000);
			const stamp = Date.now(),
				slug = 'praxis-' + stamp,
				staff = 'booking-' + stamp + '@example.ch',
				guest = 'series-' + stamp + '@example.ch';
			const token = await f.practice(staff, 'Praxis Online'),
				admin = <T>(method: string, path: string, body?: unknown) => f.api<T>(method, path, { token, body });
			await admin('PUT', '/media/physio/settings', {
				...emptyLibrarySettings(),
				publicCatalog: true,
				displayName: 'Bewegung Testpraxis',
			});
			await admin('POST', '/contracts/templates/seed-starter');
			const templates = await admin<{ id: string; title: string }[]>('GET', '/booking/contract-templates');
			expect(templates.length).toBeGreaterThan(0);
			await admin('POST', '/booking/types/seed-physio');
			const series = await admin<BookingTypeView>('POST', '/booking/types', {
				name: 'Testserie',
				description: '',
				service: 'general',
				durationMinutes: 30,
				bufferBeforeMinutes: 0,
				bufferAfterMinutes: 0,
				color: 'teal',
				onlineBookable: true,
				allowSeries: true,
				maxSeriesCount: 4,
				position: 10,
				assigneeIds: [],
			});

			const { publicToken: unused, ...config } = await admin<BookingSettingsView>('GET', '/booking/settings');
			expect(unused).toBeTruthy();
			const saved = await admin<BookingSettingsView>('PUT', '/booking/settings', {
				...config,
				slug,
				enabled: true,
				minNoticeMinutes: 720,
				cancellationCutoffHours: 0,
				defaultContractTemplateId: templates[0].id,
				approvalMode: 'instant',
				canton: 'ZH',
				publicPhone: '+41 44 000 00 00',
			});
			await admin('PUT', '/booking/availability/me', {
				rules: Array.from({ length: 7 }, (_, i) => ({
					weekday: i + 1,
					startMinute: 480,
					endMinute: 1080,
					bookableOnline: true,
					validFrom: null,
					validUntil: null,
				})),
			});
			const vacation = shiftDate(zurichDate(Date.now()), 20);
			await admin('POST', '/booking/overrides', {
				kind: 'practice_holiday',
				userId: null,
				startsOn: vacation,
				endsOn: vacation,
				startMinute: null,
				endMinute: null,
				label: 'Praxisferien',
				confirmConflicts: false,
			});
			await admin('POST', '/booking/overrides/import-holidays', { canton: 'ZH', year: Number(vacation.slice(0, 4)) });
			const page = await browser.newPage(),
				view = page.locator('main');
			try {
				await f.signIn(office, staff);
				await page.goto('/#/book/' + slug);
				await expect(view.getByRole('link', { name: 'Videothek' })).toHaveAttribute(
					'href',
					/#\/library\/[^/]+\/physio$/u,
				);
				await view.getByRole('radio', { name: new RegExp(series.name) }).check();
				await view.getByRole('button', { name: 'Weiter', exact: true }).click();
				await view.getByRole('radio', { name: 'Wiederkehrend vorschlagen' }).check();
				await view.getByRole('button', { name: 'Nächster freier Termin' }).click();
				const firstDate = await view.locator('button[aria-pressed="true"][data-date]').getAttribute('data-date');
				await office.goto('/#/calendar?view=day&date=' + firstDate);
				await view
					.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
					.first()
					.click();
				// The API may propose a replacement when the next weekly slot falls on a holiday.
				const alternative = view.getByRole('button', { name: /Ausweichtermin übernehmen/ }).first();
				const next = view.getByRole('button', { name: 'Weiter', exact: true, disabled: false });
				await expect(alternative.or(next)).toBeVisible();
				while (await alternative.isVisible()) await alternative.click();
				await expect(next).toBeVisible();
				const response = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/confirm'));
				await patient(view, guest, f.codeFor);
				const receipt = (await (await response).json()) as ConfirmedBooking;
				expect(receipt.appointments).toHaveLength(2);
				const sign = await view.getByRole('link', { name: /jetzt online unterschreiben/i }).getAttribute('href');
				expect(sign).toMatch(/#\/contract-sign\//);
				await calendarMail(f.mailpit, guest, sign!);
				const contractPage = await browser.newPage();
				try {
					await signBookingContract(contractPage, sign!);
				} finally {
					await contractPage.close();
				}
				const [first, second] = receipt.appointments;
				expect(first.appointmentId).not.toBe(second.appointmentId);
				await expectBookedVisit(office, first);
				await openDirectory(office, 'Kontakte');
				await office.getByRole('link', { name: 'Silja Buchungstest', exact: true }).click();
				await expect(office.getByText(/Testweg 12/).first()).toBeVisible();
				await expect(office.getByText(/79 000 00 00|790000000/).first()).toBeVisible();
				await office.goto('/#/calendar?view=day&date=' + zurichDate(second.startsAt));
				await expectBookedVisit(office, second);
				await view.getByRole('link', { name: 'Buchung verwalten' }).click();
				await view.getByRole('button', { name: 'Termin umbuchen' }).first().click();
				await view.getByRole('button', { name: 'Nächster freier Termin' }).click();
				await view
					.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
					.nth(2)
					.click();
				await view.getByRole('button', { name: 'Umbuchung bestätigen' }).click();
				await expect(view.getByRole('status')).toContainText('gebucht');
				await view.getByRole('button', { name: 'Termin absagen' }).first().click();
				await view.getByLabel('Alle verbleibenden Termine dieser Serie absagen').check();
				await view.getByRole('button', { name: 'Absage bestätigen' }).click();
				await expect(view.getByText('Abgesagt', { exact: true })).toHaveCount(2);
				// The first slot can cross the practice's minimum-notice boundary during this flow.
				// The next week's appointment stays eligible and must be released by series cancellation.
				const cancelledStart = receipt.appointments[1]!.startsAt;
				const freed = await f.api<{ days: { slots: { startsAt: string }[] }[] }>(
					'GET',
					'/public/booking/' +
						slug +
						'/availability?typeId=' +
						series.id +
						'&month=' +
						zurichDate(cancelledStart).slice(0, 7),
				);
				expect(freed.days.flatMap((d) => d.slots).map((s) => s.startsAt)).toContain(cancelledStart);

				const edge = await bookingEdge(f.apiUrl, slug);
				try {
					for (const path of ['/', '/login', '/embed/book-missing', '/embed/book']) {
						const headers = (await fetch(edge.origin + path)).headers;
						if (path === '/embed/book') {
							expect(headers.get('x-frame-options')).toBeNull();
							expect(headers.get('content-security-policy')).toContain(
								'frame-ancestors https: http://localhost:* http://127.0.0.1:*',
							);
						} else {
							expect(headers.get('x-frame-options')).toBe('DENY');
							expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
						}
					}
					for (const path of ['/', '/embed/book', '/embed/assets/example.js', '/embed/api/public/booking/' + slug]) {
						const response = await page.request.get(edge.origin + path, { headers: { Host: 'infralink.clinks.ch' } });
						expect(response.ok()).toBe(true);
						expect(await response.text()).toBe('pilot:' + path);
						expect(response.headers()['x-frame-options']).toBe('DENY');
						expect(response.headers()['content-security-policy']).toBe("frame-ancestors 'none'");
					}
					await page.goto(edge.url);
					const widget = page.frameLocator('iframe').locator('main');
					await expect(widget.getByRole('heading', { name: 'Online-Buchung' })).toBeVisible();
					const libraryLink = widget.getByRole('link', { name: 'Videothek' });
					await expect(libraryLink).toHaveAttribute('target', '_blank');
					const url = await libraryLink.getAttribute('href');
					expect(url).toMatch(/#\/library\/[^/]+\/physio$/u);
					await expect.poll(async () => Number(await page.locator('iframe').getAttribute('height'))).not.toBe(700);
					// A desktop host can embed the entire booking journey in a narrow column.
					await page.setViewportSize({ width: 1260, height: 880 });
					await page.locator('iframe').evaluate((frame) => (frame.style.width = '320px'));
					await expect(widget.locator('aside details')).toHaveJSProperty('open', false);
					await widget.getByRole('button', { name: 'Weiter', exact: true }).click();
					await accessibleCalendar(widget);
					expect(await widget.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
					await page.locator('iframe').evaluate((frame) => frame.style.removeProperty('width'));
					for (const [width, height] of [
						[1440, 900],
						[390, 844],
						[320, 700],
					]) {
						await page.setViewportSize({ width, height });
						await accessibleCalendar(widget);
					}
					const { publicToken: _unused, ...opts } = saved;
					await admin('PUT', '/booking/settings', { ...opts, cancellationCutoffHours: 168 });
					await widget.getByRole('button', { name: 'Nächster freier Termin' }).click();
					await widget
						.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
						.first()
						.click();
					await patient(widget, 'embed-' + stamp + '@example.ch', f.codeFor);
					const link = await widget.getByRole('link', { name: 'Buchung verwalten' }).getAttribute('href');
					await page.goto(link!);
					await expect(view.getByRole('button', { name: 'Termin absagen' })).toBeDisabled();
					const rejected = await fetch(f.apiUrl + '/public/booking/manage/' + link!.split('/manage/')[1] + '/cancel', {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: '{}',
					});
					expect(rejected.status).toBe(409);
				} finally {
					await edge.close();
				}
			} finally {
				await page.close();
			}
		},
	);
}
