import { expectInsideProgramCard } from './portal-layout.ts';
import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises the local synthetic demo');
test(
	'invites a patient, assigns a version and opens the program in a separate tab',
	{ tag: ['@media', '@physio'] },
	async ({ page, context }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		await page.getByRole('switch', { name: 'Persönliche Zuweisungen' }).check();
		await expect(page.getByText('Persönliche Zuweisungen gespeichert')).toBeVisible();
		await page.goto('/#/media/physio');
		await page.getByRole('button', { name: 'Videos verwalten' }).click();
		await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
		await page.getByRole('option').first().click();
		await page
			.getByLabel('Titel', { exact: true })
			.fill('Kontrollierte Bewegung im Sitzen für einen langen Schulungstitel');
		await page.getByRole('switch', { name: 'Für persönliche Freigaben geeignet' }).check();
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByText('Fassung gespeichert')).toBeVisible();
		await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
		await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
		const fixture = await page.evaluate(() => {
			const t = JSON.parse(localStorage.getItem('clinks.workspace.session')!).tenantId;
			const db = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
			for (const role of db.partyRoles.filter(
				(r: { tenantId: string; role: string }) => r.tenantId === t && r.role === 'patient',
			)) {
				const p = db.parties.find((p: { id: string; archived: boolean }) => p.id === role.partyId && !p.archived);
				const email = db.partyContactPoints.find(
					(c: { partyId: string; channel: string }) => c.partyId === p?.id && c.channel === 'email',
				)?.value;
				if (
					email &&
					db.partyContactPoints.filter(
						(c: { value: string; channel: string }) => c.channel === 'email' && c.value === email,
					).length === 1
				)
					return { tenantId: t, partyId: role.partyId, email };
			}
			throw Error('Demo needs one patient with a unique email');
		});
		await page.goto('/#/physio/' + fixture.partyId);
		await page.getByRole('button', { name: 'Zugang einladen' }).click();
		const link = await page.getByRole('link', { name: 'Demo-Einladung öffnen' }).getAttribute('href');
		const guest = await context.newPage();
		await guest.goto('/' + link);
		await guest.getByLabel('E-Mail-Adresse').fill(fixture.email);
		await guest.getByRole('button', { name: 'Code anfordern' }).click();
		await guest.setViewportSize({ width: 390, height: 844 });
		const code = guest.locator('#viewer-code');
		await code.fill('111111');
		await guest.getByRole('button', { name: 'Code bestätigen' }).click();
		await expect(guest.getByRole('alert')).toContainText('Der Code ist ungültig.');
		await guest.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
		await expect(guest.getByRole('alert')).toContainText('The code is invalid.');
		await expect(code).toHaveAccessibleDescription('The code is invalid.');
		await expect(code).toHaveValue('111111');
		await guest.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
		await expect(code).toHaveAccessibleDescription('Der Code ist ungültig.');
		await guest.getByLabel('Bestätigungscode').fill('000000');
		await expect(guest.getByRole('alert')).toHaveCount(0);
		await guest.getByRole('button', { name: 'Code bestätigen' }).click();
		await expect(guest.getByText('Sie sind angemeldet.')).toBeVisible();
		await page.getByRole('button', { name: 'Aktualisieren', exact: true }).click();
		await page.getByRole('button', { name: 'Inhalte zuweisen' }).click();
		await page.getByRole('combobox', { name: 'Übung oder Playlist auswählen' }).click();
		await page.getByRole('option', { name: /Kontrollierte Bewegung/ }).click();
		await page.getByRole('button', { name: 'Persönliche Anleitung hinzufügen' }).click();
		await page.getByLabel('Persönliche Anleitung', { exact: true }).fill('Persönliche Demo-Anleitung');
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			const dialog = page.getByRole('dialog');
			expect(
				await dialog.evaluate(
					(e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1,
				),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('assignment-' + width + '.png') });
		}
		await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
		await expect(page.getByText('Änderung gespeichert.')).toBeVisible();
		await guest.setViewportSize({ width: 390, height: 844 });
		await guest.reload();
		await expect(guest.getByText('Persönliche Demo-Anleitung')).toBeVisible();
		await guest.getByRole('button', { name: 'Wiedergabe starten' }).click();
		const player = guest.locator('video');
		await expect(player).toBeVisible();
		await expect(player).toHaveAttribute('controlslist', 'nodownload');
		await expect(player).toHaveAttribute('draggable', 'false');
		await expect(guest.locator('a[download]')).toHaveCount(0);
		for (const type of ['contextmenu', 'dragstart']) {
			expect(
				await player.evaluate(
					(element, name) => !element.dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true })),
					type,
				),
			).toBe(true);
		}
		await expect(guest.getByRole('heading', { name: /Kontrollierte Bewegung/ })).toHaveCount(1);
		await expect(guest.getByRole('article').getByRole('list')).toHaveCount(0);
		await expect(guest.getByRole('button', { name: /Wiedergabe starten|Weiter mit/ })).toHaveCount(0);
		await expect.poll(() => guest.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
		await guest.locator('video').evaluate((v: HTMLVideoElement) => v.play());
		await expect.poll(() => guest.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
		for (const [width, height] of [
			[320, 700],
			[390, 844],
			[1440, 900],
		]) {
			await guest.setViewportSize({ width, height });
			await expectInsideProgramCard(guest);
			await guest.screenshot({ path: test.info().outputPath('viewer-playing-' + width + '.png') });
		}
		// Pausing saves the position: after a reload the program offers to continue there.
		await guest.locator('video').evaluate((v: HTMLVideoElement) => v.pause());
		await expect
			.poll(() => guest.evaluate(() => Object.keys(localStorage).some((key) => key.endsWith('.positions'))))
			.toBe(true);
		await guest.reload();
		await expect(guest.getByRole('button', { name: /^Weiter mit «Kontrollierte Bewegung/ })).toBeVisible();
		await page.getByRole('button', { name: /^Aktionen für Kontrollierte Bewegung/ }).click();
		await page.getByRole('menuitem', { name: 'Widerrufen', exact: true }).click();
		await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
		// The demo answers with a network's delay: reload the guest only once the revocation is saved.
		const plan = page
			.getByRole('article')
			.filter({ has: page.getByRole('heading', { name: /^Kontrollierte Bewegung/ }) });
		await expect(plan).toContainText('Widerrufen');
		await guest.reload();
		await expect(guest.getByText('Aktuell sind keine Inhalte für Sie freigegeben.')).toBeVisible();
	},
);

test(
	'opens assigned Spitex training with its own team session while sales are off',
	{ tag: ['@media', '@spitex'] },
	async ({ page, context }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/settings/media');
		await page.getByRole('switch', { name: 'Persönliche Zuweisungen' }).check();
		await page.getByRole('switch', { name: 'Interne Bibliothek' }).check();
		await expect(page.getByRole('switch', { name: 'Neue Verkäufe erlauben' })).not.toBeChecked();
		await expect(page.getByText('Interne Bibliothek gespeichert')).toBeVisible();
		await page.goto('/#/media/spitex');
		await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
		await page.getByRole('option').first().click();
		await page.getByLabel('Titel', { exact: true }).fill('Schulung für das Spitex-Team');
		await page.getByRole('switch', { name: 'Für persönliche Freigaben geeignet' }).check();
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByText('Fassung gespeichert')).toBeVisible();
		await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
		await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
		const { userId, tenantId } = await page.evaluate(() =>
			JSON.parse(localStorage.getItem('clinks.workspace.session')!),
		);
		await page.goto('/#/team/' + userId);
		await page.getByRole('button', { name: 'Inhalte zuweisen' }).click();
		await page.getByRole('combobox', { name: 'Übung oder Playlist auswählen' }).click();
		await page.getByRole('option', { name: /Schulung für das Spitex-Team/ }).click();
		const assignment = page.getByRole('dialog', { name: 'Inhalte zuweisen' });
		const confirm = assignment.getByRole('button', { name: 'Bestätigen', exact: true });
		const cancel = assignment.getByRole('button', { name: 'Abbrechen' });
		await page.setViewportSize({ width: 720, height: 450 });
		await expect(confirm).toBeInViewport({ ratio: 1 });
		await assignment.getByRole('button', { name: 'Persönliche Anleitung hinzufügen' }).press('Enter');
		const note = assignment.getByLabel('Persönliche Anleitung');
		await expect(note).toBeFocused();
		await expect(note).toBeInViewport({ ratio: 1 });
		await note.fill('Bitte vor der nächsten Teamsitzung anschauen. '.repeat(6));
		await expect(note).toBeInViewport({ ratio: 1 });
		for (const [width, height] of [
			[844, 390],
			[320, 700],
			[390, 844],
			[1440, 900],
		] as const) {
			await page.setViewportSize({ width, height });
			await expect(cancel).toBeInViewport({ ratio: 1 });
			await expect(confirm).toBeInViewport({ ratio: 1 });
			await expect(note).toBeFocused();
			await expect(note).toBeInViewport({ ratio: 1 });
		}
		await page.setViewportSize({ width: 844, height: 390 });
		await note.focus();
		await page.keyboard.press('Tab');
		await expect(cancel).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(note).toBeFocused();
		await expect(note).toBeInViewport({ ratio: 1 });
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await expect(confirm).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByText('Änderung gespeichert.')).toBeVisible();
		const viewer = await context.newPage();
		await viewer.goto('/#/media/viewer/' + tenantId + '/spitex');
		await viewer.getByRole('button', { name: 'Mit angemeldetem CLinks-Konto fortfahren' }).click();
		await viewer.getByRole('button', { name: 'Wiedergabe starten' }).click();
		await expect.poll(() => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
		await viewer.locator('video').evaluate((v: HTMLVideoElement) => v.play());
		await expect
			.poll(() => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
			.toBeGreaterThan(0);
		await expectInsideProgramCard(viewer);
		await viewer.screenshot({ path: test.info().outputPath('spitex-training-desktop.png') });
		await viewer.getByRole('button', { name: 'Persönlichen Zugang abmelden' }).click();
		await expect(viewer.locator('video')).toHaveCount(0);
	},
);

test(
	'changes the language of an access error in the guest portal without opening a session',
	{ tag: ['@media', '@spitex'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/media/viewer/01904200-4910-7000-8000-000000000001/spitex');
		const language = page.getByRole('combobox', { name: /^(Sprache|Language)$/ });
		await page.getByRole('button', { name: 'Mit angemeldetem CLinks-Konto fortfahren' }).click();
		const alert = page.getByRole('alert');
		await expect(alert).toContainText('Für diese Aktion fehlen die erforderlichen Rechte.');
		await language.selectOption('en-US');
		await expect(alert).toContainText('You do not have permission to perform this action.');
		await language.selectOption('de-CH');
		await expect(alert).toContainText('Für diese Aktion fehlen die erforderlichen Rechte.');
		const title = await page.getByRole('heading', { level: 1 }).boundingBox();
		const control = await language.boundingBox();
		expect(title && control && title.y < control.y + control.height && control.y < title.y + title.height).toBe(true);
		await page.setViewportSize({ width: 320, height: 700 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
		await page.goto('/#/media/viewer/unbekannt/physio');
		await expect(alert).toContainText('Der Eintrag wurde nicht gefunden.');
		await language.selectOption('en-US');
		await expect(alert).toContainText('The record was not found.');
	},
);
