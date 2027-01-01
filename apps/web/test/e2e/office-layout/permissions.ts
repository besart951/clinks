import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function permissionsTests() {
	for (const width of [1440, 390]) {
		test(
			`marks editable values with a pen and shows the rest as plain text at ${width}px`,
			{ tag: ['@physio', '@settings', '@auth'] },
			async ({ page, browser }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/physio');
				await page.getByRole('table').getByRole('link').first().click();
				await expect(page).toHaveURL(/#\/physio\/[0-9a-f-]+$/);
				const master = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
				const editable = master.getByTitle('Klicken zum Bearbeiten').first();
				await expect(editable.locator('svg.lucide-pencil')).toHaveCount(1);
				// Accounting may read the tariff details, not change them: text, no greyed-out form.
				const reader = await browser.newPage({ viewport: { width, height: 844 } });
				await signIn(reader, 'jonas.keller@stille.ch');
				await reader.goto('/#/settings/tariffs');
				const practice = reader.getByRole('region', { name: 'Praxis', exact: true });
				await expect(practice.getByText('GLN der Praxis', { exact: true })).toBeVisible();
				await expect(practice.getByRole('textbox')).toHaveCount(0);
				await expect(reader.locator('fieldset[disabled]')).toHaveCount(0);
				await expect(practice.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
				await reader.close();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`lets the team's manager change a workload in place and shows one's own as text at ${width}px`,
			{ tag: ['@time', '@auth'] },
			async ({ page, browser }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/time');
				await page.getByRole('radio', { name: /^Team/ }).click();
				await page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' }).click();
				const percent = page.getByRole('textbox', { name: 'Pensum (%)' });
				await percent.fill('80');
				// The hours follow the percent.
				await expect(page.getByRole('textbox', { name: 'Wochenstunden' })).toHaveValue('33:36');
				await page.getByRole('button', { name: 'Speichern' }).click();
				await expect(page.getByText('Pensum von Sandra Roth gespeichert')).toBeVisible();
				await expect(page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 80 % · 33:36 h' })).toBeVisible();
				// One's own workload is set by someone else: text with the reason, for the manager too.
				await page.getByRole('radio', { name: 'Konten' }).click();
				await expect(page.getByRole('button', { name: /^Pensum von Besi Morina ändern/ })).toHaveCount(0);
				await expect(page.getByRole('button', { name: 'Warum «100 % · 42:00 h» nicht änderbar ist' })).toBeVisible();
				// Staff see their own as text and have no team view.
				const staff = await browser.newPage({ viewport: { width, height: 844 } });
				await signIn(staff, 'sandra.roth@stille.ch');
				await staff.goto('/#/time');
				await staff.getByRole('radio', { name: 'Konten' }).click();
				await expect(staff.getByText('100 % · 42:00 h')).toBeVisible();
				await expect(staff.getByRole('button', { name: /^Pensum von/ })).toHaveCount(0);
				await staff.close();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`edits the team in place: function on click, workload beside it, own row protected at ${width}px`,
			{ tag: ['@settings', '@time'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings/team');
				const sandra = page.getByRole('row').filter({ hasText: 'Sandra Roth' });
				await page.getByRole('button', { name: /Offene Einladungen [0-9]+/ }).click();
				await expect(page.getByRole('heading', { name: /Offene Einladungen/ })).toBeFocused();
				await expect(sandra.locator('[data-mobile-role]')).toHaveCount(width < 640 ? 1 : 0);
				if (width >= 768) {
					// No permanent inputs: the function is text until it is clicked.
					await expect(sandra.getByRole('textbox')).toHaveCount(0);
					await sandra.getByRole('button', { name: 'Funktion von Sandra Roth ändern: Physiotherapeutin' }).click();
					const input = sandra.getByRole('textbox', { name: 'Funktion von Sandra Roth' });
					await input.fill('Leitende Physiotherapeutin');
					await input.press('Enter');
					await expect(
						sandra.getByRole('button', { name: 'Funktion von Sandra Roth ändern: Leitende Physiotherapeutin' }),
					).toBeVisible();
				} else {
					// On a phone the function is the subtitle under the name.
					await expect(sandra.getByText('Physiotherapeutin', { exact: true }).first()).toBeVisible();
				}
				if (width >= 1024)
					await expect(sandra.getByRole('button', { name: /^Pensum von Sandra Roth ändern/ })).toBeVisible();
				// One's own row: role as text, no signing out or deactivating oneself.
				const own = page.getByRole('row').filter({ hasText: 'Besi Morina' });
				await own.getByRole('button', { name: 'Weitere Aktionen' }).click();
				await expect(page.getByRole('menuitem', { name: 'Deaktivieren' })).toHaveCount(0);
				await page.keyboard.press('Escape');
				// The name leads to the person's page.
				await sandra.getByRole('link', { name: 'Sandra Roth' }).click();
				await expect(page).toHaveURL(/#\/team\/[0-9a-f-]+/);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`says «Nur Ansicht» where the role only reads, instead of greyed-out actions at ${width}px`,
			{
				tag: ['@finance', '@booking', '@auth'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page, 'sandra.roth@stille.ch');
				await page.goto('/#/finance');
				const label = page.getByRole('button', { name: 'Nur Ansicht' });
				await expect(label).toBeVisible();
				await expect(page.getByRole('link', { name: /Neue Rechnung/ })).toHaveCount(0);
				await label.click();
				await expect(page.getByText(/Du kannst hier alles ansehen/)).toBeVisible();
				await page.keyboard.press('Escape');
				await page.goto('/#/finance/payments');
				await expect(page.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
				// Online booking: a therapist keeps their own hours, the practice's settings are someone else's.
				await page.goto('/#/settings/booking');
				await expect(page.getByRole('button', { name: 'Eigene Zeiten' })).toBeVisible();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`opens a file with what it needs first: appointment, prescription, one primary action at ${width}px`,
			{
				tag: ['@physio', '@spitex', '@contacts'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/physio');
				await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
				const summary = page.getByRole('region', { name: 'Auf einen Blick' });
				await expect(summary.getByText('Nächster Termin')).toBeVisible();
				await expect(summary.getByText('Verordnungen')).toBeVisible();
				// Reachable without scrolling to the end of the file on a phone.
				const box = (await summary.boundingBox())!;
				expect(box.y).toBeLessThan(844);
				// One blue action in the header, the rest behind ⋯.
				const header = page.locator('main header').first();
				await expect(header.locator('[data-slot="button"].bg-primary')).toHaveCount(1);
				await page.getByRole('button', { name: 'Aktionen für «Giuseppe Hofer»' }).click();
				await expect(page.getByRole('menuitem', { name: 'Kontakt', exact: true })).toBeVisible();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`keeps warnings in view in the lists and filters them from the hint at ${width}px`,
			{
				tag: ['@physio', '@finance', '@spitex'],
			},
			async ({ page, browser }) => {
				await signIn(page);
				await page.setViewportSize({ width, height: 844 });
				await page.goto('/#/physio');
				// The hint stands above the list; a click shows exactly these patients.
				const hint = page.getByRole('button', { name: /brauchen eine neue Verordnung/ });
				await expect(hint).toBeVisible();
				const count = Number((await hint.innerText()).match(/\d+/)?.[0]);
				await hint.click();
				await expect(page.locator('main tbody tr')).toHaveCount(count);
				await expect(page.locator('main tbody time')).toHaveCount(count);
				await expect(page.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
				const patients = page.getByRole('region', { name: 'Patient:innen' });
				await expect(
					patients
						.getByText(/Verordnung (abgelaufen|läuft bald ab)|Keine aktive Verordnung|Fast alle Sitzungen/)
						.first(),
				).toBeVisible();
				// Invoices keep their status, also as cards on a phone.
				await page.goto('/#/finance');
				const invoices = page.getByRole('region', { name: 'Rechnungen' });
				await expect(
					invoices
						.getByText(/Offen|Bezahlt|Überfällig|Entwurf/)
						.locator('visible=true')
						.first(),
				).toBeVisible();
				// Clients: the search and the filters in one bar, the next visit in every row or card.
				// A second browser: after a phone width the sidebar with the workspace switch is folded.
				const spitex = await browser.newPage();
				await signIn(spitex);
				await spitex.getByRole('button', { name: 'Arbeitsbereich' }).click();
				await spitex.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
				await spitex.setViewportSize({ width, height: 844 });
				await spitex.goto('/#/spitex/clients');
				await expect(spitex.getByRole('button', { name: 'Filter', exact: true })).toBeVisible();
				await expect(
					spitex
						.getByRole('region', { name: 'Klient:innen' })
						.getByText(/\d{2}\.\d{2}\.\d{4}/)
						.locator('visible=true')
						.first(),
				).toBeVisible();
				await spitex.close();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`changes a workload from a date on and keeps the earlier one in the history at ${width}px`,
			{ tag: ['@time', '@auth'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/time');
				await page.getByRole('radio', { name: /^Team/ }).click();
				const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }).slice(0, 7);
				const next = new Date(month + '-01T12:00:00Z');
				next.setUTCMonth(next.getUTCMonth() + 1);
				const iso = next.toISOString().slice(0, 10);
				await page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' }).click();
				const history = page.getByRole('region', { name: 'Verlauf' });
				const previousEntry = await history.getByRole('listitem').last().innerText();
				await page.getByRole('textbox', { name: 'Pensum (%)' }).fill('80');
				await page.getByLabel('Gültig ab').fill(iso);
				await page.getByRole('button', { name: 'Speichern' }).click();
				await expect(page.getByText('Pensum von Sandra Roth gespeichert')).toBeVisible();
				// This week still counts full time; the new workload waits for its day.
				const edit = page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' });
				await expect(edit).toBeVisible();
				await edit.click();
				const day = `01.${String(next.getUTCMonth() + 1).padStart(2, '0')}.${next.getUTCFullYear()}`;
				await expect(history.getByRole('listitem').first()).toContainText(`ab ${day}`);
				await expect(history.getByRole('listitem').first()).toContainText('80 % · 33:36 h');
				await expect(history.getByRole('listitem').last()).toHaveText(previousEntry);
				await expect(history.getByRole('listitem').last()).toContainText('100 % · 42:00 h');
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}
}
