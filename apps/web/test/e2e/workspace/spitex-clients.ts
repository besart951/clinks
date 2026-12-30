import { expect, test } from '@playwright/test';
import { addContactField, signIn, switchAccount } from '../helpers.ts';

export function spitexClientsTests() {
	test('switches the Spitex client list between table and cards', { tag: '@spitex' }, async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex/clients');
		await expect(page.getByRole('table')).toBeVisible();
		await page.getByRole('button', { name: 'Karten' }).click();
		await expect(page).toHaveURL(/view=cards/);
		await expect(page.getByRole('table')).toHaveCount(0);
		const card = page.getByRole('main').getByRole('listitem').first().getByRole('link');
		await expect(card).toContainText('Letzte 7 Tage');
		await page.reload();
		await expect(page.getByRole('button', { name: 'Karten' })).toHaveAttribute('aria-pressed', 'true');
		await card.click();
		await expect(page).toHaveURL(/#\/spitex\/clients\/[0-9a-f-]+/);
	});

	test(
		'keeps a client’s status on the role: ended clients leave the list and the plan, paused ones get no visits',
		{ tag: ['@spitex', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(page).toHaveURL(/#\/dashboard$/);
			await page.goto('/#/spitex/clients');
			const rows = page.getByRole('main').getByRole('row');
			await expect(rows.nth(1)).toBeVisible();
			const shown = await rows.count();
			// The demo has one ended client: shown only when asked for (status behind «Filter»).
			await page.getByRole('button', { name: 'Filter', exact: true }).click();
			const filters = page.locator('[data-slot="popover-content"]');
			await filters.getByRole('combobox', { name: 'Status' }).click();
			await page.getByRole('option', { name: 'Beendet', exact: true }).click();
			await expect(rows).toHaveCount(2);
			await filters.getByRole('combobox', { name: 'Status' }).click();
			await page.getByRole('option', { name: 'Alle ausser beendet' }).click();
			await expect(rows).toHaveCount(shown);
			await page.keyboard.press('Escape');

			// Pausing a client on their page: no new visit can be planned for them.
			// Active clients carry no badge: the first one without any.
			const row = rows.filter({ hasNot: page.getByText(/^(Anfrage|Pausiert|Im Spital|Beendet)$/) }).nth(1);
			const name = (await row.getByRole('link').first().innerText()).trim();
			await row.getByRole('link').first().click();
			await page.getByRole('combobox', { name: 'Status' }).click();
			await page.getByRole('option', { name: 'Pausiert' }).click();
			await expect(page.getByText('Zurzeit keine neuen Einsätze: Pausiert.', { exact: true })).toBeVisible();
			await page.getByRole('main').getByRole('link', { name: 'Klient:innen', exact: true }).click();
			await expect(rows.filter({ hasText: name })).toContainText('Pausiert');
		},
	);

	test(
		'adds a client from the open visits and plans their first visit',
		{ tag: ['@spitex', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			const add = page.getByRole('button', { name: 'Einsatz für Klient:in planen' }).last();
			await expect(add).toHaveCSS('opacity', '0');
			await page.getByText('Offene Einsätze', { exact: true }).first().hover();
			await expect(add).toHaveCSS('opacity', '1');
			// The «+» first offers the clients already in care: picking one plans another visit for them.
			await add.click();
			await page.getByRole('combobox', { name: 'Klient:in suchen' }).fill('Laura');
			await page.getByRole('option', { name: /Laura/ }).first().click();
			const visit = page.getByRole('dialog', { name: 'Neuer Termin' });
			await expect(visit.locator('#a-contact')).toContainText('Laura');
			await visit.getByRole('button', { name: 'Abbrechen' }).click();
			await expect(visit).toBeHidden();
			// Or it takes on a new client and plans their first visit.
			await page.getByText('Offene Einsätze', { exact: true }).first().hover();
			await add.click();
			await page.getByRole('option', { name: 'Neue:r Klient:in' }).click();
			await page.getByLabel('Vorname').fill('Rosa');
			await page.getByLabel('Nachname').fill('Planbar');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(visit.locator('#a-contact')).toHaveText('Rosa Planbar');
			await expect(visit.getByLabel('Tätigkeit', { exact: true })).toHaveValue('');
		},
	);

	test(
		'opens the client week from an open visit and can still edit a single appointment',
		{ tag: ['@spitex', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex?date=2026-11-24');
			const card = page
				.getByRole('listitem')
				.filter({ has: page.getByRole('button', { name: /zuweisen an$/ }) })
				.first();
			const edit = card.getByRole('button', { name: /^Behandlungsplan von .+ bearbeiten$/ });
			await expect(edit).toHaveCSS('opacity', '0');
			await card.hover();
			await expect(edit).toHaveCSS('opacity', '1');
			await edit.click();
			await expect(page.getByRole('dialog', { name: /Behandlungsplan/ })).toBeVisible();
			await page.keyboard.press('Escape');
			await card.getByRole('button', { name: 'Weitere Aktionen' }).click();
			await page.getByRole('menuitem', { name: /Angaben von .+ bearbeiten/ }).click();
			const contact = page.getByRole('dialog', { name: 'Kontakt bearbeiten' });
			if (!(await contact.getByLabel('Telefon').isVisible())) await addContactField(page, 'Telefon');
			await contact.getByLabel('Telefon').fill('+41 32 555 66 77');
			await contact.getByRole('button', { name: 'Speichern' }).click();
			await expect(contact).toBeHidden();
			await expect(page.getByRole('dialog', { name: 'Neuer Termin' })).toHaveCount(0);
			const week = card.getByRole('button', { name: /^Wochenplan von .+ bearbeiten$/ });
			await week.click();
			const sheet = page.getByRole('dialog', { name: /^Wochenplan/ });
			await expect(sheet).toBeVisible();
			await expect(page.getByRole('dialog', { name: 'Kontakt bearbeiten' })).toHaveCount(0);
			await expect(sheet.getByRole('button', { name: /Einsatz hinzufügen/ })).toHaveCount(7);
			const single = sheet.getByRole('button', { name: 'Nur dieser Einsatz' });
			await single.click();
			const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
			await expect(editor.locator('#a-contact')).toBeVisible();
			const title = editor.getByLabel('Tätigkeit', { exact: true });
			await title.click();
			await expect(title).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(editor).toBeHidden();
			await expect(single).toBeFocused();
			await single.press('Enter');
			await expect(editor.locator('#a-date')).toBeFocused();
		},
	);

	test(
		'releases a week of the Spitex plan to the staff and withdraws it again',
		{ tag: '@spitex' },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			// The current week of the demo is released; next week is still a draft.
			const status = page.getByRole('status').filter({ hasText: /KW \d+ ·/ });
			await expect(status).toContainText('Freigegeben');
			await page.getByRole('button', { name: 'Datum wählen' }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Woche', exact: true }).click();
			await page.getByRole('dialog').locator('[aria-pressed="true"][data-cell]').focus();
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('Enter');
			await expect(status).toContainText('Entwurf');
			await expect(status).toContainText('Mitarbeitende sehen diese Woche noch nicht.');
			// The state is a menu: who sees the week, and the release itself.
			const state = page.getByRole('button', { name: /^KW \d+ · Entwurf$/ });
			await expect(state).toHaveText(/Entwurf/);
			await state.click();
			await expect(page.getByRole('menu')).toContainText('Mitarbeitende sehen diese Woche noch nicht.');
			await page.getByRole('menuitem', { name: 'Woche freigeben' }).click();
			const dialog = page.getByRole('dialog', { name: /KW \d+/ });
			await expect(dialog).toContainText(/\d+ Einsätze für \d+ Mitarbeitende werden sichtbar/);
			await dialog.getByRole('button', { name: 'Woche freigeben' }).click();
			await expect(page.getByText(/^KW \d+ freigegeben$/)).toBeVisible();
			await expect(status).toContainText('Freigegeben');
			await expect(status).toContainText('von Besi Morina');

			await page.getByRole('button', { name: /^KW \d+ · Freigegeben$/ }).click();
			await page.getByRole('menuitem', { name: 'Freigabe entziehen' }).click();
			await dialog.getByRole('button', { name: 'Freigabe entziehen' }).click();
			await expect(status).toContainText('Entwurf');
			await state.click();
			await expect(page.getByRole('menuitem', { name: 'Woche freigeben' })).toBeVisible();
		},
	);

	test(
		'shows staff only their own visits, and a week only once it is released',
		{ tag: ['@spitex', '@auth'] },
		async ({ page }) => {
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			// No plan, no clients, no team calendar: the calendar holds only the own visits.
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
			await expect(navigation.getByRole('link', { name: 'Spitex' })).toHaveCount(0);
			await expect(navigation.getByRole('link', { name: 'Kontakte' })).toHaveCount(0);
			await page.goto('/#/spitex/clients');
			await expect(page.getByText('Kein Zugriff')).toBeVisible();

			// The old address still leads there: the list of the own visits.
			await page.goto('/#/visits');
			await expect(page).toHaveURL(/view=list/);
			await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
			await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
			await expect(page.getByRole('tab', { name: 'Team' })).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Nur meine' })).toHaveCount(0);
			const visits = page.getByRole('listitem').filter({ hasText: /\d+ min/ });
			await expect(visits.first()).toBeVisible();
			// The address opens the route; whom to call waits behind «Kontakte ▾».
			await expect(visits.first().getByRole('link', { name: /^Route zu .+ in Google Maps/ })).toHaveAttribute(
				'href',
				/google\.com\/maps\/dir\/\?api=1&destination=/,
			);
			await expect(visits.first().getByText('Hausärzt:in:')).toBeHidden();
			await visits
				.first()
				.getByRole('button', { name: /^Kontakte/ })
				.click();
			await expect(visits.first().getByRole('link', { name: /^\+41/ })).toHaveAttribute('href', /^tel:/);
			// Whom to call for the client: the GP (and for some the emergency contact), nothing else of their links.
			await expect(visits.first().getByText('Hausärzt:in:')).toBeVisible();
			await expect(visits.first().getByRole('link', { name: /^Dr\. med\. .+ anrufen/ })).toHaveAttribute(
				'href',
				/^tel:/,
			);
			await expect(page.getByText('Krankenkasse:')).toHaveCount(0);
			// Next week is a draft: nothing of it shows.
			await page.getByRole('button', { name: 'Weiter', exact: true }).click();
			await expect(page.getByText(/Der Plan für KW \d+ ist noch in Arbeit/)).toBeVisible();
			await expect(visits).toHaveCount(0);

			// The planner releases next week …
			await switchAccount(page, 'besi@stille.ch');
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			for (let day = 0; day < 7; day++) await page.getByRole('button', { name: 'Weiter', exact: true }).click();
			await page.getByRole('button', { name: /^KW \d+ · Entwurf$/ }).click();
			await page.getByRole('menuitem', { name: 'Woche freigeben' }).click();
			await page
				.getByRole('dialog', { name: /KW \d+/ })
				.getByRole('button', { name: 'Woche freigeben' })
				.click();
			await expect(page.getByText(/^KW \d+ freigegeben$/)).toBeVisible();

			// … and Daniel hears about it: the notification leads to the week, which is there, read-only.
			await switchAccount(page, 'daniel.moser@spitex-seeland.ch');
			await page.getByRole('button', { name: /Benachrichtigungen/ }).click();
			await page.getByRole('button', { name: /Dein Einsatzplan für KW \d+ ist da\./ }).click();
			await expect(page).toHaveURL(/#\/calendar\?.*date=\d{4}-\d{2}-\d{2}/);
			await expect(visits.first()).toBeVisible();
			await expect(page.getByRole('button', { name: /freigeben|Zuweisen|Neuer Einsatz/ })).toHaveCount(0);

			// On a phone the bar at the bottom offers only what the role may open.
			await page.setViewportSize({ width: 390, height: 800 });
			const bar = page.getByRole('navigation', { name: 'Schnellnavigation' });
			await expect(bar.getByRole('link')).toHaveText(['Start', 'Kalender', 'Meldungen']);
		},
	);
}
