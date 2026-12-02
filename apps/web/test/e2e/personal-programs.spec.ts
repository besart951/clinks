import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises the local synthetic demo');
async function expectPlayerInsideCard(page: Page) {
	const card = page.getByRole('article').filter({ has: page.locator('video') });
	await expect(card).toBeVisible();
	const overflow = await card.evaluate((article) => {
		const bounds = article.getBoundingClientRect();
		return [...article.querySelectorAll('button, h2, h3, section, video, ol, li, p')]
			.filter((child) => {
				const rect = child.getBoundingClientRect();
				return (
					rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || child.scrollWidth > child.clientWidth + 1
				);
			})
			.map((child) => child.tagName);
	});
	expect(overflow).toEqual([]);
}
test('invites a patient, assigns a version and opens the program in a separate tab', async ({ page, context }) => {
	await signIn(page);
	await page.goto('/#/settings/media');
	await page.getByLabel('Persönliche Zuweisungen').check();
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await expect(page.getByText('Einstellungen gespeichert')).toBeVisible();
	await page.goto('/#/media/physio');
	await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
	await page.getByRole('option').first().click();
	await page
		.getByLabel('Titel', { exact: true })
		.fill('Kontrollierte Bewegung im Sitzen für einen langen Schulungstitel');
	await page.getByLabel('Für persönliche Freigaben geeignet').check();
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
	await guest.getByLabel('Bestätigungscode').fill('000000');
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
	await guest.getByRole('button', { name: /Weiter mit/ }).click();
	await expect(guest.locator('video')).toBeVisible();
	await expect.poll(() => guest.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
	await guest.locator('video').evaluate((v: HTMLVideoElement) => v.play());
	await expect.poll(() => guest.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
	for (const [width, height] of [
		[320, 700],
		[390, 844],
		[1440, 900],
	]) {
		await guest.setViewportSize({ width, height });
		await expectPlayerInsideCard(guest);
		await guest.screenshot({ path: test.info().outputPath('viewer-playing-' + width + '.png') });
	}
	await page.getByRole('button', { name: 'Widerrufen', exact: true }).click();
	await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
	await guest.reload();
	await expect(guest.getByText('Aktuell sind keine Inhalte für Sie freigegeben.')).toBeVisible();
});

test('opens assigned Spitex training with its own team session while sales are off', async ({ page, context }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/settings/media');
	await page.getByLabel('Persönliche Zuweisungen').check();
	await page.getByLabel('Interne Bibliothek').check();
	await expect(page.getByLabel('Neue Verkäufe erlauben')).not.toBeChecked();
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await expect(page.getByText('Einstellungen gespeichert')).toBeVisible();
	await page.goto('/#/media/spitex');
	await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
	await page.getByRole('option').first().click();
	await page.getByLabel('Titel', { exact: true }).fill('Schulung für das Spitex-Team');
	await page.getByLabel('Für persönliche Freigaben geeignet').check();
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await expect(page.getByText('Fassung gespeichert')).toBeVisible();
	await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
	await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
	const { userId, tenantId } = await page.evaluate(() => JSON.parse(localStorage.getItem('clinks.workspace.session')!));
	await page.goto('/#/team/' + userId);
	await page.getByRole('button', { name: 'Inhalte zuweisen' }).click();
	await page.getByRole('combobox', { name: 'Übung oder Playlist auswählen' }).click();
	await page.getByRole('option', { name: /Schulung für das Spitex-Team/ }).click();
	await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
	await expect(page.getByText('Änderung gespeichert.')).toBeVisible();
	const viewer = await context.newPage();
	await viewer.goto('/#/media/viewer/' + tenantId + '/spitex');
	await viewer.getByRole('button', { name: 'Mit angemeldetem CLinks-Konto fortfahren' }).click();
	await viewer.getByRole('button', { name: /Weiter mit/ }).click();
	await expect.poll(() => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
	await viewer.locator('video').evaluate((v: HTMLVideoElement) => v.play());
	await expect.poll(() => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
	await expectPlayerInsideCard(viewer);
	await viewer.screenshot({ path: test.info().outputPath('spitex-training-desktop.png') });
	await viewer.getByRole('button', { name: 'Persönlichen Zugang abmelden' }).click();
	await expect(viewer.locator('video')).toHaveCount(0);
});
