import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
import { seriesFixture, suggestionFixture } from './suggestion-fixture.ts';
import { layoutProblems } from './layout-probe.ts';

/**
 * Every page and the main dialogs, on a phone and on a desktop, with the demo data: nothing may reach past the
 * viewport or be cut off by its container (see `layoutProblems`). Each case carries its module's tag, so a pull
 * request that changes a module checks that module's pages; the nightly run checks them all.
 */
test.skip(!!process.env.VITE_API_URL, 'Uses the populated demo workspace.');

type Account = 'admin' | 'spitex' | 'care';
type Step = { name: string; open: (page: Page) => Promise<void> };
type Area = { tag: string; account: Account; steps: Step[] };

const page = (path: string): Step => ({ name: path, open: (tab) => goto(tab, path) });
const record = (list: string, link: string): Step => ({
	name: `${list} › first record`,
	async open(tab) {
		await goto(tab, list);
		await tab.locator(`main a[href^="#${link}"]:not([href$="/new"])`).filter({ visible: true }).first().click();
		await tab.waitForURL(new RegExp(`#${link}.+`));
	},
});
const dialog = (path: string, button: string): Step => ({
	name: `${path} › ${button}`,
	async open(tab) {
		await goto(tab, path);
		await tab.getByRole('button', { name: button, exact: true }).first().click();
		await expect(tab.getByRole('dialog').first()).toBeVisible();
	},
});

/** A finger's tap on the first appointment of the day: its summary opens in a sheet. */
const tappedAppointment: Step = {
	name: '/calendar?view=day › tapped appointment',
	async open(tab) {
		await goto(tab, '/calendar?view=day');
		await tab
			.getByRole('grid')
			.first()
			.getByRole('button')
			.first()
			.evaluate((button) =>
				button.dispatchEvent(new PointerEvent('click', { bubbles: true, detail: 1, pointerType: 'touch' })),
			);
		await expect(tab.getByRole('dialog').first()).toBeVisible();
	},
};

/** The planning's «⋯»; on a phone also a person's day and week, opened from the list. */
const planningTools: Step = {
	name: '/spitex › ⋯ and a person',
	async open(tab) {
		await goto(tab, '/spitex');
		await tab.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
		await expect(tab.getByRole('menu')).toBeVisible();
		await tab.keyboard.press('Escape');
		const person = tab.getByRole('main').getByRole('button', { name: /^Daniel Moser/ });
		if (await person.isVisible()) {
			await person.click();
			await expect(tab.getByRole('dialog', { name: 'Daniel Moser' })).toBeVisible();
		}
	},
};

const workWindows: Step = {
	name: '/spitex › confirmed working hours',
	async open(tab) {
		await goto(tab, '/spitex');
		await tab.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
		await tab.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
		const load = tab.getByRole('dialog', { name: /Auslastung der Woche/ });
		await load.getByRole('button', { name: 'Kapazität' }).click();
		await load.getByRole('button', { name: /^Fatma Yilmaz/ }).click();
		await load.getByRole('button', { name: /Arbeitsfenster für Fatma/ }).click();
		const editor = tab.getByRole('dialog', { name: 'Arbeitsfenster', exact: true });
		await editor.getByRole('button', { name: /Zeitfenster am Montag/ }).click();
		await expect(editor.getByLabel(/Montag.*Beginn 1/)).toBeVisible();
	},
};

const missingReport: Step = {
	name: '/spitex/services › record a missing care report',
	async open(tab) {
		await goto(tab, '/spitex/services');
		await tab.locator('summary').filter({ hasText: 'Einsätze ohne Pflegebericht' }).click();
		await tab
			.getByRole('button', { name: /^Bericht erfassen/ })
			.first()
			.click();
		await tab.getByRole('textbox', { name: 'Pflegebericht' }).fill('Befinden stabil.');
	},
};

const missingService: Step = {
	name: '/spitex/services › record a missing service',
	async open(tab) {
		await goto(tab, '/spitex/services');
		await tab.locator('summary').filter({ hasText: 'Fehlende Leistungsnachweise' }).click();
		await tab
			.getByRole('button', { name: /^Leistungen erfassen/ })
			.first()
			.click();
		await expect(tab.getByRole('dialog').getByLabel('Tätigkeit')).toBeVisible();
	},
};

/** Every open month picked at once, and the dialog that closes them. */
const closeMonths: Step = {
	name: '/spitex/services › close the open months',
	async open(tab) {
		await goto(tab, '/spitex/services');
		await tab.getByRole('checkbox', { name: /^Alle offenen auswählen/ }).click();
		await tab.getByRole('button', { name: /^Ausgewählte abschliessen \(\d+\)$/ }).click();
		await expect(tab.getByRole('dialog').first()).toBeVisible();
	},
};

const areas: Area[] = [
	{ tag: 'shell', account: 'admin', steps: ['/dashboard', '/activity', '/notifications', '/help'].map(page) },
	{
		tag: 'contacts',
		account: 'admin',
		steps: [page('/contacts'), dialog('/contacts', 'Neuer Kontakt'), record('/contacts', '/contacts/')],
	},
	{
		tag: 'calendar',
		account: 'admin',
		steps: [
			page('/calendar'),
			page('/calendar?view=team'),
			page('/calendar?view=calendar&unit=month'),
			page('/calendar?view=list&unit=week'),
			page('/calendar?view=board&unit=week'),
			dialog('/calendar', 'Neuer Termin'),
			tappedAppointment,
		],
	},
	{ tag: 'planner', account: 'admin', steps: [page('/calendar?view=board&types=tasks')] },
	{ tag: 'mail', account: 'admin', steps: ['/mail', '/mail/campaigns', '/mail/templates'].map(page) },
	{ tag: 'documents', account: 'admin', steps: [page('/documents')] },
	{
		tag: 'contracts',
		account: 'admin',
		steps: [page('/contracts'), dialog('/contracts?tab=templates', 'Vorlagenbibliothek')],
	},
	{
		tag: 'finance',
		account: 'admin',
		steps: [
			page('/finance'),
			record('/finance', '/finance/invoices/'),
			page('/finance/expenses'),
			page('/finance/payments'),
			page('/finance/reports'),
			// Last: the new draft counts as unsaved and keeps the page from being left.
			page('/finance/invoices/new'),
		],
	},
	{
		tag: 'insights',
		account: 'admin',
		steps: [
			page('/insights'),
			page('/insights?detail=revenue'),
			page('/insights?detail=owed'),
			page('/insights?detail=unbilled'),
			page('/insights?detail=team'),
		],
	},
	{
		tag: 'time',
		account: 'admin',
		steps: [page('/time'), page('/time?view=vacations'), dialog('/time?view=vacations', 'Ferien eintragen')],
	},
	{ tag: 'physio', account: 'admin', steps: [page('/physio'), record('/physio', '/physio/')] },
	{ tag: 'media', account: 'admin', steps: [page('/media/physio'), page('/media/physio/offers')] },
	{
		tag: 'settings',
		account: 'admin',
		steps: [
			'/settings',
			'/settings/profile',
			'/settings/team',
			'/settings/roles',
			'/settings/labels',
			'/settings/storage',
			'/settings/billing',
			'/settings/privacy',
			'/settings/media',
			'/settings/tariffs',
			'/settings/mail',
			'/settings/booking',
		].map(page),
	},
	{
		tag: 'spitex',
		account: 'spitex',
		steps: [
			page('/spitex'),
			planningTools,
			page('/spitex/clients'),
			record('/spitex/clients', '/spitex/clients/'),
			page('/spitex/services'),
			closeMonths,
			{
				name: 'Spitex visit billing',
				async open(tab) {
					await goto(tab, '/dashboard');
					await tab.locator('summary').filter({ hasText: 'Noch zu verrechnen' }).first().click();
					await tab.getByRole('link', { name: 'Einsätze prüfen' }).first().click();
					await expect(tab.getByRole('heading', { name: /Einsätze prüfen/ })).toBeVisible();
				},
			},
			page('/spitex/time'),
			missingReport,
			page('/spitex/clients'),
			missingService,
			workWindows,
			{
				name: '/spitex › client week',
				async open(tab) {
					await goto(tab, '/spitex');
					await tab
						.getByRole('button', { name: /^Wochenplan von .+ bearbeiten$/ })
						.first()
						.click();
					const sheet = tab.getByRole('dialog', { name: /Wochenplan/ });
					await expect(sheet.getByRole('button', { name: /Einsatz hinzufügen/ })).toHaveCount(7);
				},
			},
			{
				name: '/spitex › suggested staff for an open visit',
				async open(tab) {
					const { panel } = await suggestionFixture(tab);
					await expect(panel.getByRole('button', { name: /^Zuweisen an/ })).toHaveCount(2);
				},
			},
			{
				name: '/spitex › repeat an assignment as a series',
				async open(tab) {
					await seriesFixture(tab);
					await tab
						.getByRole('button', { name: /^Zuweisung für .* wiederholen$/ })
						.first()
						.click();
					await expect(tab.getByRole('button', { name: /^Dienstag, 13\. Januar/ })).toBeVisible();
				},
			},
			{
				name: '/spitex › edit a treatment schedule',
				async open(tab) {
					await tab.keyboard.press('Escape');
					await tab
						.getByRole('button', { name: /Behandlungsplan von/ })
						.first()
						.click();
					const sheet = tab.getByRole('dialog', { name: /Behandlungsplan/ });
					await sheet.getByText('Als Serie kopieren').first().click();
					await expect(sheet.getByRole('button', { name: 'So', exact: true }).last()).toBeVisible();
				},
			},
			{
				name: '/spitex › assign a visit',
				async open(tab) {
					await tab.keyboard.press('Escape');
					await tab.getByRole('button', { name: 'Verwerfen', exact: true }).click();
					await tab
						.getByRole('button', { name: /zuweisen an$/ })
						.first()
						.click();
					await expect(tab.getByLabel('Einsatzbeginn')).toBeVisible();
					await expect(tab.getByRole('button', { name: /^Zuweisen an/ }).first()).toBeVisible();
				},
			},
		],
	},
	{
		tag: 'spitex',
		account: 'care',
		steps: [page('/calendar?view=list&mine=1'), page('/calendar?view=calendar&unit=week'), page('/dashboard')],
	},
];

async function goto(tab: Page, path: string) {
	const target = new RegExp(`#${path.replace(/[?]/g, '\\?')}$`);
	// A navigation still finishing from the previous step can take the address back: go again until it holds.
	await expect(async () => {
		await tab.goto('/#' + path);
		await expect(tab).toHaveURL(target, { timeout: 1_000 });
	}).toPass({ timeout: 15_000 });
	await expect(tab.locator('main').first()).toBeVisible();
}

async function signInAs(tab: Page, account: Account) {
	if (account === 'care') return signIn(tab, 'daniel.moser@spitex-seeland.ch');
	if (account === 'admin') return signIn(tab);
	// The workspace menu sits in the open sidebar, which a phone shows as a drawer: sign in and switch at desktop width.
	const size = tab.viewportSize()!;
	await tab.setViewportSize({ width: 1440, height: 900 });
	await signIn(tab);
	await tab.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await tab.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(tab.getByText('Stille Spitex Seeland').first()).toBeVisible();
	await tab.setViewportSize(size);
}

for (const [width, height] of [
	[390, 844],
	[1440, 900],
] as const) {
	for (const area of areas) {
		test(`${area.tag} (${area.account}) fits at ${width}px`, { tag: ['@layout', `@${area.tag}`] }, async ({ page }) => {
			test.slow();
			await page.setViewportSize({ width, height });
			await signInAs(page, area.account);
			for (const step of area.steps) {
				await step.open(page);
				// Data arrives and skeletons give way within a moment; a real overflow stays.
				await expect
					.poll(() => layoutProblems(page), { message: `${step.name} at ${width}px`, timeout: 5_000 })
					.toEqual([]);
			}
		});
	}
}
