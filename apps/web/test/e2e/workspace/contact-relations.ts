import { employmentEntryFlow } from '../employment-entries.ts';
import { expect, test } from '@playwright/test';
import { addContactField, addContactSection, signIn } from '../helpers.ts';

export function contactRelationsTests() {
	test(
		'chooses a comment mention at the caret with the keyboard',
		{ tag: ['@contacts', '@collab'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/contacts');
			await page
				.getByRole('link')
				.filter({ hasText: /Baumann/ })
				.first()
				.click();
			const comment = page.getByRole('textbox', { name: 'Neuer Kommentar' });
			await comment.fill(' links');
			await comment.press('Home');
			await comment.pressSequentially('@');
			const suggestion = page.getByRole('list', { name: 'Person erwähnen' }).getByRole('button').first();
			await expect(suggestion).toBeVisible();
			const name = await suggestion.getAttribute('aria-label');
			await comment.press('Tab');
			await expect(suggestion).toBeFocused();
			await suggestion.press('Enter');
			await expect(comment).toBeFocused();
			await expect(comment).toHaveValue('@' + name + '  links');
			await expect(suggestion).toHaveCount(0);
		},
	);

	test(
		'gives contacts fixed roles that follow the booked modules: a Physio patient stays in Physio',
		{ tag: ['@contacts', '@physio'] },
		async ({ page }) => {
			await signIn(page);
			// Stille Physio: Physio is booked, Spitex is not.
			await page.goto('/#/contacts');
			await page.getByRole('button', { name: 'Neuer Kontakt' }).first().click();
			const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			await addContactField(page, 'Rollen');
			const roles = form.getByRole('group', { name: 'Rollen' });
			await expect(roles.getByRole('switch', { name: 'Patient:in' })).toBeVisible();
			await expect(roles.getByRole('switch', { name: 'Klient:in' })).toHaveCount(0);
			await form.getByLabel('Vorname').fill('Rita');
			await form.getByLabel('Nachname').fill('Rollentest');
			await roles.getByRole('switch', { name: 'Patient:in' }).click();
			await form.getByRole('button', { name: 'Speichern' }).click();
			await expect(form).toBeHidden();
			await expect(page).toHaveURL(/#\/contacts\/[0-9a-f-]+$/);

			// The role puts her on the patient list and shows on her page; the list filters by role.
			await page.goto('/#/physio');
			await expect(page.getByRole('heading', { name: 'Patient:innen', exact: true })).toBeVisible();
			await expect(page.getByText('Rita Rollentest').first()).toBeVisible();
			await page.goto('/#/contacts?role=patient');
			await expect(page.getByRole('link').filter({ hasText: 'Rita Rollentest' })).toHaveCount(1);
			await page.getByRole('link').filter({ hasText: 'Rita Rollentest' }).first().click();
			await expect(page.getByText('Patient:in', { exact: true }).first()).toBeVisible();

			// Spitex: neither the Physio role nor its filter exists there, and Spitex has its own clients.
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(page).toHaveURL(/#\/dashboard$/);
			await expect(page.getByRole('button', { name: 'Arbeitsbereich' })).toContainText('Stille Spitex Seeland');
			await page.goto('/#/contacts');
			await page.getByRole('button', { name: /^Filter/ }).click();
			await page.getByRole('combobox', { name: 'Rollen' }).click();
			await expect(page.getByRole('option', { name: 'Klient:in' })).toBeVisible();
			await expect(page.getByRole('option', { name: 'Patient:in' })).toHaveCount(0);
		},
	);

	test(
		'picks contact labels from a managed catalog, bound to roles, and filters the list by them',
		{ tag: '@contacts' },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();

			// Settings › Merkmale: the Spitex suggestions are there; a region is added.
			await page.goto('/#/settings/labels');
			const region = page.getByRole('region', { name: 'Region', exact: true });
			await expect(page.getByRole('region', { name: 'KLV-Leistungsgruppen' })).toBeVisible();
			await region.getByRole('textbox', { name: 'Neuer Wert in «Region»' }).fill('Ins');
			await region.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			// Values read as text and edit in place; the grip orders them.
			await expect(region.getByRole('listitem').last()).toContainText('Ins');
			await expect(region.getByRole('textbox', { name: 'Name des Werts' })).toHaveCount(0);
			await expect(region.getByRole('button', { name: '«Ins» verschieben' })).toBeVisible();

			// A new client: the client groups only show once the role is switched on; nothing is typed.
			await page.goto('/#/contacts');
			await page.getByRole('button', { name: 'Neuer Kontakt' }).first().click();
			const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			await form.getByLabel('Vorname').fill('Lena');
			await form.getByLabel('Nachname').fill('Merkmal');
			await expect(form.getByRole('combobox', { name: 'Zuweisung durch' })).toHaveCount(0);
			await addContactField(page, 'Merkmale');
			await form.getByRole('combobox', { name: 'Region' }).click();
			await page.getByRole('option', { name: 'Ins' }).click();
			await addContactField(page, 'Rollen');
			await form.getByRole('group', { name: 'Rollen' }).getByRole('switch', { name: 'Klient:in' }).click();
			await form.getByRole('combobox', { name: 'Zuweisung durch' }).click();
			await page.getByRole('option', { name: 'Spital' }).click();
			await form.getByRole('button', { name: 'C Grundpflege' }).click();
			await form.getByRole('button', { name: 'Speichern' }).click();
			await expect(form).toBeHidden();

			// Her page shows the assigned values. Catalog controls open on request.
			await expect(
				page.locator('[id="section-contact.labels"]').getByText('C Grundpflege', { exact: true }),
			).toBeVisible();
			await expect(page.getByRole('combobox', { name: 'Region' })).toHaveCount(0);
			await page.getByRole('button', { name: 'Merkmal hinzufügen' }).click();
			await expect(page.getByRole('combobox', { name: 'Zuweisung durch' })).toHaveText('Spital');
			await expect(page.getByRole('combobox', { name: 'Region' })).toHaveText('Ins');
			await expect(page.getByRole('button', { name: 'C Grundpflege' })).toHaveAttribute('aria-pressed', 'true');
			await page.keyboard.press('Escape');

			// The list filters by label.
			await page.goto('/#/contacts');
			await page.getByRole('button', { name: /^Filter/ }).click();
			await page.getByRole('checkbox', { name: 'Ins' }).click();
			await page.keyboard.press('Escape');
			await expect(page.getByRole('link').filter({ hasText: 'Lena Merkmal' })).toHaveCount(1);
			await expect(page.locator('tbody tr')).toHaveCount(1);
		},
	);

	test(
		'adds an employment on request and keeps its optional position visible after saving',
		{ tag: '@contacts' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			await page.getByLabel('Vorname').fill('Mira');
			await page.getByLabel('Nachname').fill('Arbeitsort');
			await page.getByRole('button', { name: 'Speichern', exact: true }).click();
			const add = page.getByRole('button', { name: 'Arbeitsverhältnis hinzufügen', exact: true });
			const form = page.getByRole('form', { name: 'Arbeitsverhältnis hinzufügen' });
			await expect(add).toHaveCount(0);
			await expect(form).toHaveCount(0);
			await addContactSection(page, 'Arbeitsverhältnis');
			const party = form.getByRole('combobox', { name: 'Organisation', exact: true });
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			await expect(form.getByText('Bitte einen Kontakt wählen.')).toBeVisible();
			await expect(party).toBeFocused();
			await party.click();
			await page
				.getByRole('listbox')
				.getByRole('option', { name: /Concordia/ })
				.click();
			await expect(form.getByLabel('Funktion', { exact: true })).toHaveCount(0);
			await form.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'Funktion', exact: true }).click();
			await form.getByLabel('Funktion', { exact: true }).fill('Teamleitung Rehabilitation');
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			await expect(form).toHaveCount(0);
			await expect(page.getByRole('listitem').filter({ hasText: 'Teamleitung Rehabilitation' }).last()).toBeVisible();
			await expect(add).toBeFocused();
		},
	);

	test(
		'links contacts to each other: the GP of a patient shows on both pages, the insurer is a company',
		{ tag: '@contacts' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/physio');
			await page.getByRole('row').nth(1).getByRole('link').first().click();
			const patient = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
			// The insurer came over from the old text field as a link to the company.
			const links = page.getByRole('button', { name: /^Beziehungen/ });
			await expect(links).toBeVisible();
			await expect(page.getByText(/^Krankenkasse/).first()).toBeVisible();

			const form = page.getByRole('form', { name: 'Beziehung hinzufügen' });
			const add = page.getByRole('button', { name: 'Beziehung hinzufügen', exact: true });
			await expect(form).toHaveCount(0);
			await add.click();
			await expect(form.getByRole('combobox', { name: 'Art der Beziehung' })).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(add).toBeFocused();
			await add.click();
			await form.getByRole('combobox', { name: 'Art der Beziehung' }).click();
			await page.getByRole('option', { name: 'Hausärzt:in' }).click();
			await form.getByRole('combobox', { name: 'Kontakt wählen' }).click();
			await page.getByPlaceholder('Kontakt suchen …').fill('Hausarztpraxis');
			await page.getByRole('option', { name: /Hausarztpraxis Seeland/ }).click();
			await expect(form.getByRole('textbox', { name: 'Notiz (optional)' })).toHaveCount(0);
			await form.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'Notiz', exact: true }).click();
			await form.getByRole('textbox', { name: 'Notiz (optional)' }).fill('seit 2019');
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			// The innermost item: the section's list sits inside the page's own lists.
			const row = page.getByRole('listitem').filter({ hasText: 'Hausarztpraxis Seeland' }).last();
			await expect(row).toContainText('Hausärzt:in');
			await expect(row).toContainText('seit 2019');

			// The other way round on the practice's page.
			await row.getByRole('link', { name: 'Hausarztpraxis Seeland', exact: true }).click();
			await expect(page.getByRole('listitem').filter({ hasText: patient }).last()).toContainText('Hausärzt:in von');
		},
	);

	test(
		'edits employment-scoped contact details and international addresses at 1440 px',
		{ tag: '@contacts' },
		async ({ page }, info) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await employmentEntryFlow(page, info);
		},
	);
}
