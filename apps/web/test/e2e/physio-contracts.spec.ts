import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { signIn } from './helpers.ts';
import { failOnCspViolations } from './csp-guard.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises the synthetic practice.');
failOnCspViolations();
const fixture = (name: string) => fileURLToPath(new URL('./fixtures/' + name, import.meta.url));
async function dimensions(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}
async function loseConfirmation(page: Page, stage: 'issue' | 'version' = 'issue') {
	await page.evaluate((stage) => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			original.call(this, key, value);
			if (
				key === 'clinks.demo.contracts.v1' &&
				(stage === 'issue' || JSON.parse(value).templates.some((t: { versions: unknown[] }) => t.versions.length > 0))
			) {
				Storage.prototype.setItem = original;
				throw new Error('Lost confirmation');
			}
		};
	}, stage);
}
for (const [width, height] of [
	[1440, 900],
	[390, 844],
	[320, 700],
]) {
	test(
		'imports, issues, countersigns and revokes a patient contract at ' + width + 'px',
		{ tag: ['@physio', '@contracts'] },
		async ({ page }) => {
			test.setTimeout(100_000);
			await page.setViewportSize({ width, height });
			await page.addInitScript(() =>
				Object.defineProperty(navigator, 'clipboard', {
					configurable: true,
					value: { writeText: () => Promise.reject(Error('denied')) },
				}),
			);
			await signIn(page);
			await page.goto('/#/contracts?tab=templates&scope=physio');
			await page.getByRole('button', { name: 'Neue Vorlage' }).click();
			await page
				.getByRole('dialog', { name: 'Neue Vorlage' })
				.getByRole('button', { name: /^Aus Word-Dokument/ })
				.setInputFiles(fixture('practice-consent.docx'));
			await page.getByLabel('Vertragstitel').fill('Empfangsvereinbarung');
			await expect(page.getByRole('textbox', { name: 'Vertragstext' })).toContainText('Vereinbarung aus der Praxis');
			await page.getByRole('button', { name: 'Unterzeichnende hinzufügen' }).click();
			// The new signer stays in view with its signature field.
			await expect(
				page.getByRole('tabpanel').getByRole('listitem').last().getByRole('button', { name: 'Unterschrift' }),
			).toBeVisible();
			await dimensions(page);
			await page.screenshot({ path: test.info().outputPath('studio-' + width + '.png') });
			if (width === 390) await loseConfirmation(page, 'version');
			await page.getByRole('button', { name: 'Speichern', exact: true }).click();
			if (width === 390) {
				await expect(page.getByRole('alert')).toContainText('Die Bestätigung fehlt');
				await page.getByRole('button', { name: 'Erneut versuchen' }).click();
			}
			await expect(page.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
			await page.getByRole('button', { name: 'Vorlagen', exact: true }).click();
			await expect(page.getByRole('row').filter({ hasText: 'Empfangsvereinbarung' })).toBeVisible();
			// The same templates as cards: the first lines of the text above, name and facts below.
			await page.getByRole('button', { name: 'Karten' }).click();
			const card = page.getByRole('article').filter({ hasText: 'Empfangsvereinbarung' });
			await expect(card.getByRole('button', { name: 'Empfangsvereinbarung', exact: true })).toBeVisible();
			await expect(card).toContainText('Vereinbarung aus der Praxis');
			await expect(card).toContainText('Version 1');
			await dimensions(page);
			await page.getByRole('button', { name: 'Tabelle' }).click();
			await page.goto('/#/physio');
			await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
			const section = page.locator('[id="section-patient.contracts"]');
			await section.getByRole('button', { name: 'Vertrag erstellen' }).click();
			const wizard = page.getByRole('dialog', { name: 'Vertrag erstellen' });
			// The practice's own template is available alongside the defaults.
			await expect(wizard.getByRole('radio', { name: 'Behandlungsvertrag', exact: true })).toBeVisible();
			await wizard.getByText('Empfangsvereinbarung', { exact: true }).click();
			await expect(wizard.getByRole('radio', { name: 'Empfangsvereinbarung' })).toBeChecked();
			await wizard.getByRole('button', { name: 'Weiter' }).click();
			await wizard.locator('input[type=email]').first().fill('patient@example.invalid');
			const presign = width === 390;
			if (presign) {
				await wizard.getByLabel('Als Praxis jetzt unterschreiben').check();
				await signPractice(wizard, page);
			}
			await wizard.getByRole('button', { name: 'Weiter' }).click();
			await dimensions(page);
			// The delivery is one named group of radios; the arrow keys move between its options.
			const delivery = wizard.getByRole('group', { name: 'Versandart wählen' });
			await expect(delivery.getByRole('radio', { name: 'Signaturlink kopieren' })).toBeChecked();
			await delivery.getByRole('radio', { name: 'Signaturlink kopieren' }).focus();
			await page.keyboard.press('ArrowDown');
			await expect(delivery.getByRole('radio', { name: 'Per E-Mail senden' })).toBeChecked();
			await page.keyboard.press('ArrowUp');
			await expect(delivery.getByRole('radio', { name: 'Signaturlink kopieren' })).toBeChecked();
			if (width === 320) await loseConfirmation(page);
			await wizard.getByRole('button', { name: 'Zur Unterschrift freigeben' }).click();
			if (width === 320) {
				await expect(wizard.getByRole('alert')).toContainText('Die Bestätigung fehlt');
				await wizard.getByRole('button', { name: 'Erneut versuchen' }).click();
			}
			await expect(wizard).toBeHidden();
			const link = section.getByRole('textbox', { name: /Unterschriftslink/ });
			await expect(link).toHaveValue(/#\/contract-sign\//);
			await section.getByRole('button', { name: 'Unterschriftslink kopieren' }).click();
			await expect(link).toBeFocused();
			if (!presign) {
				await section.getByRole('button', { name: 'Gegenzeichnen' }).click();
				await signPractice(section, page);
				await section.getByRole('button', { name: 'Gegenzeichnen' }).last().click();
			}
			await expect(section.getByText(/Teilweise unterzeichnet/).first()).toBeVisible();
			await section.getByRole('button', { name: 'Erinnern' }).click();
			await section.locator('summary').click();
			await expect(section.locator('ol li').filter({ hasText: /Erinnerung/i })).toHaveCount(1);
			await section.getByRole('button', { name: 'Link widerrufen' }).click();
			const confirm = page.getByRole('dialog', { name: 'Link widerrufen' });
			await confirm.getByRole('button', { name: 'Link widerrufen' }).click();
			await expect(link).toHaveCount(0);
			await expect(section.getByText(/Widerrufen ·/).first()).toBeVisible();
			await page.goto('/#/contracts?tab=templates&scope=physio');
			await page.getByRole('button', { name: 'Aktionen für «Empfangsvereinbarung»' }).click();
			await page.getByRole('menuitem', { name: 'Vorlage löschen' }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Vorlage löschen' }).click();
			await expect(page.getByText('Empfangsvereinbarung', { exact: true })).toHaveCount(0);
		},
	);
}
async function signPractice(container: ReturnType<Page['locator']>, page: Page) {
	await container.getByLabel('Ort', { exact: true }).fill('Zürich');
	await container.getByRole('button', { name: 'Unterschrift', exact: true }).click();
	const pad = page.getByRole('dialog', { name: 'Unterschrift', exact: true });
	await pad.getByRole('button', { name: 'Tippen' }).click();
	await pad.getByLabel('Name', { exact: true }).fill('Test Praxis');
	await pad.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
}
test(
	'places an overlay with the keyboard and saves a reusable PDF template',
	{ tag: ['@physio', '@contracts'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/contracts?tab=templates');
		await page.getByRole('button', { name: 'Neue Vorlage' }).click();
		await page
			.getByRole('dialog', { name: 'Neue Vorlage' })
			.getByRole('button', { name: /^PDF mit Feldern/ })
			.setInputFiles(fixture('practice-base.pdf'));
		await page.getByLabel('Vertragstitel').fill('PDF-Vereinbarung');
		const field = page.getByRole('button', { name: /^Unterschrift ·/ });
		await expect(field).toBeVisible();
		const x = await field.evaluate((el) => el.parentElement!.style.left);
		await field.focus();
		await field.press('ArrowRight');
		expect(await field.evaluate((el) => el.parentElement!.style.left)).not.toBe(x);
		const w = await field.evaluate((el) => el.parentElement!.style.width);
		await field.press('Shift+ArrowRight');
		expect(await field.evaluate((el) => el.parentElement!.style.width)).not.toBe(w);
		await dimensions(page);
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
	},
);

test(
	'keeps focus in the field settings when a new contract field is named',
	{ tag: ['@physio', '@contracts'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contracts?tab=templates&scope=physio');
		await page.getByRole('button', { name: 'Neue Vorlage', exact: true }).click();
		await page.getByRole('button', { name: /^Leeres Dokument/ }).click();
		await page.getByRole('tab', { name: 'Felder' }).click();
		const add = page
			.getByRole('region', { name: 'Feld einfügen' })
			.getByRole('button', { name: 'Checkbox', exact: true });
		const label = page.getByRole('region', { name: 'Ausgewähltes Feld' }).getByLabel('Bezeichnung', { exact: true });
		// Move into the new setting before the browser paints, as a fast keyboard user can.
		const retained = await add.evaluate(async (button) => {
			if (!(button instanceof HTMLButtonElement)) throw new Error('Expected the add-field button');
			button.focus();
			button.click();
			await Promise.resolve();
			const input = button
				.closest('[role="tabpanel"]')
				?.querySelector<HTMLInputElement>('section input[data-slot="input"]');
			if (!input) throw new Error('Field settings did not open');
			input.focus();
			await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
			return document.activeElement === input;
		});
		expect(retained).toBe(true);
		await label.fill('Behandlung akzeptiert');
		await label.press('Tab');
		await expect(
			page
				.getByRole('region', { name: 'Alle Felder' })
				.getByRole('button', { name: /^Behandlung akzeptiert\s*Empfänger:in$/ }),
		).toHaveCount(1);
	},
);

test(
	'opens a new template from the dialog and moves through the toolbar with the arrow keys',
	{ tag: ['@physio', '@contracts'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contracts?tab=templates');
		await page.getByRole('button', { name: 'Neue Vorlage', exact: true }).click();
		await page.getByRole('button', { name: /^Leeres Dokument/ }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Noch nicht gespeichert' })).toBeVisible();
		const toolbar = page.getByRole('toolbar', { name: 'Formatierung' });
		const bold = toolbar.getByRole('button', { name: /^Fett/ });
		await bold.focus();
		await page.keyboard.press('ArrowRight');
		await expect(toolbar.getByRole('button', { name: /^Kursiv/ })).toBeFocused();
		await expect(bold).toHaveAttribute('tabindex', '-1');
		// Typed placeholders become chips; leaving with changes asks first.
		await page.getByRole('textbox', { name: 'Vertragstext' }).click();
		await page.keyboard.type('Guten Tag {{party.firstName}}');
		await expect(
			page.getByRole('textbox', { name: 'Vertragstext' }).locator('[data-contract-node="placeholder"]'),
		).toHaveText('Vorname');
		await page.getByRole('button', { name: 'Vorlagen', exact: true }).click();
		await page
			.getByRole('dialog', { name: 'Änderungen verwerfen?' })
			.getByRole('button', { name: 'Verwerfen' })
			.click();
		await expect(page.getByRole('heading', { name: 'Verträge & Vorlagen' })).toBeVisible();
	},
);
