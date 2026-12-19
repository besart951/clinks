import { expect, test, type Page } from '@playwright/test';
test.skip(!!process.env.VITE_API_URL, 'Exercises synthetic tokens only.');
const token = 'T'.repeat(43);
async function recipient(page: Page, otp: boolean) {
	await page.addInitScript(
		({ token, otp }) => {
			if (localStorage.getItem('clinks.demo.contracts.v1')) return;
			const roleKey = 'patient',
				fields = [
					{ id: 'accept', type: 'checkbox', roleKey, label: 'Unterlagen gelesen', required: true },
					{ id: 'sig', type: 'signature', roleKey, label: 'Unterschrift Behandlung', required: true },
					{ id: 'sig2', type: 'signature', roleKey, label: 'Unterschrift Einwilligung', required: true },
					{ id: 'practice', type: 'text', roleKey: 'team', label: 'Praxisbestätigung', required: true },
				];
			const signers = [
				{
					id: crypto.randomUUID(),
					roleKey,
					roleLabel: 'Patient:in',
					kind: 'external',
					required: true,
					signingOrder: 1,
					signerName: 'Testperson',
					signerEmail: 'test@example.ch',
					status: 'pending',
					signedAt: null,
					place: null,
					token,
					values: {},
				},
				{
					id: crypto.randomUUID(),
					roleKey: 'team',
					roleLabel: 'Praxis',
					kind: 'practice',
					required: true,
					signingOrder: 2,
					signerName: 'Praxis',
					signerEmail: null,
					status: 'waiting',
					signedAt: null,
					place: null,
					token: '',
					values: {},
				},
			];
			const row = {
				id: crypto.randomUUID(),
				scope: 'physio',
				kind: 'editor',
				title: 'Vertrag zur Behandlung',
				locale: 'de-CH',
				tenantId: crypto.randomUUID(),
				status: 'pending',
				expiresAt: new Date(Date.now() + 3600000).toISOString(),
				createdAt: new Date().toISOString(),
				requireOtp: otp,
				allowDecline: true,
				practice: 'Testpraxis',
				order: 'sequential',
				fields,
				roleKey,
				signers,
				roles: signers.map((s) => ({
					key: s.roleKey,
					label: s.roleLabel,
					kind: s.kind,
					order: s.signingOrder,
					required: s.required,
				})),
				auditEvents: [],
				documentJson: {
					type: 'doc',
					content: [
						{ type: 'paragraph', content: [{ type: 'text', text: 'Vereinbarung für den Empfang.' }] },
						...fields.map((f) => ({ type: 'paragraph', content: [{ type: 'contractField', attrs: { id: f.id } }] })),
					],
				},
			};
			localStorage.setItem(
				'clinks.demo.contracts.v1',
				JSON.stringify({ templates: [], contracts: [row], receipts: [], signatures: {} }),
			);
		},
		{ token, otp },
	);
	await page.goto('/#/contract-sign/' + token + '?kiosk=1');
}
for (const [width, height] of [
	[1440, 900],
	[844, 390],
	[390, 844],
	[320, 700],
]) {
	test('guides and clears an isolated kiosk signature at ' + width + 'px', { tag: '@contracts' }, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await recipient(page, true);
		await expect(page.getByText(/t\*\*\*@example.ch/)).toBeVisible();
		await expect(page.getByText('Vereinbarung für den Empfang.')).toHaveCount(0);
		const code = page.getByLabel('Sechsstelliger Bestätigungscode');
		const verify = page.getByRole('button', { name: 'E-Mail bestätigen' });
		await code.fill('111111');
		await verify.click();
		await expect(code).toBeFocused();
		await expect(code).toHaveAccessibleDescription('Der Code stimmt nicht. Prüfe die sechs Ziffern.');
		await expect(code).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByRole('alert')).toBeInViewport();
		await expect(page.getByText('Vereinbarung für den Empfang.')).toHaveCount(0);
		await code.fill('000000');
		await expect(page.getByRole('alert')).toHaveCount(0);
		await expect(code).toHaveAttribute('aria-invalid', 'false');
		await expect(code).toHaveAccessibleDescription('');
		await verify.click();
		await expect(page.getByRole('heading', { name: 'Vertrag zur Behandlung' })).toBeVisible();
		await expect(page.getByText('Wartet auf Praxis')).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
		).toBe(true);
		const smallTargets = await page.locator('main button:visible,main input:visible').evaluateAll((controls) =>
			controls
				.filter((el) => {
					const hit = el instanceof HTMLInputElement && el.type === 'checkbox' ? (el.closest('label') ?? el) : el;
					const bounds = hit.getBoundingClientRect();
					return bounds.width < 44 || bounds.height < 44;
				})
				.map((el) => el.getAttribute('aria-label') ?? el.textContent),
		);
		expect(smallTargets).toEqual([]);
		const path = test.info().outputPath('sign-' + width + '.png');
		await page.screenshot({ path });
		await test.info().attach('signer-' + width, { path, contentType: 'image/png' });
		await page.getByRole('button', { name: 'Nächstes Pflichtfeld' }).click();
		await expect(page.getByLabel('Unterlagen gelesen')).toBeFocused();
		await page.getByLabel('Unterlagen gelesen').check();
		await page.getByRole('button', { name: 'Unterschrift Behandlung' }).click();
		const dialog = page.getByRole('dialog', { name: 'Unterschrift Behandlung' });
		await expect(dialog).toBeVisible();
		if (width === 320) {
			const pad = dialog.locator('canvas'),
				b = (await pad.boundingBox())!;
			expect(await pad.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
			const touch = await page.context().newCDPSession(page);
			await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
			for (const [type, x, y] of [
				['touchStart', 5, 5],
				['touchMove', 20, 22],
				['touchMove', 35, 8],
			] as const)
				await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: b.x + x, y: b.y + y }] });
			await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
			await touch.detach();
		} else {
			await dialog.getByRole('button', { name: 'Tippen' }).click();
			await dialog.getByRole('textbox').fill('Testperson');
		}
		await dialog.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
		await page.getByRole('button', { name: /Für alle weiteren Felder/ }).click();
		await expect(page.getByRole('status')).toContainText('Noch 0 von 3');
		await page.getByLabel('Ort der Unterschrift').fill('Zürich');
		await page.getByLabel(/Ich habe den Vertrag gelesen/).check();
		await page.getByRole('button', { name: 'Verbindlich unterschreiben' }).click();
		await expect(page.getByRole('heading', { name: /Gegenzeichnung steht noch aus/ })).toBeVisible();
		await page.getByRole('button', { name: 'Fertig und Bildschirm leeren' }).click();
		await expect(page).toHaveURL(/#\/sign-complete$/);
		await expect(page.getByRole('heading', { name: /nächste Person/ })).toBeVisible();
	});
}
test('a recipient can decline and explain a correction', { tag: '@contracts' }, async ({ page }) => {
	await recipient(page, false);
	await page.getByRole('button', { name: 'Ablehnen oder Korrektur anfragen' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('textbox').fill('Bitte Schreibweise prüfen.');
	await dialog.getByRole('button', { name: 'Ablehnung bestätigen' }).click();
	await expect(page.getByRole('heading', { name: 'Deine Rückmeldung wurde übermittelt.' })).toBeVisible();
	expect(
		await page.evaluate(() => JSON.parse(localStorage.getItem('clinks.demo.contracts.v1')!).contracts[0].declineReason),
	).toBe('Bitte Schreibweise prüfen.');
});

test(
	'keeps ink and keyboard access across rotation and clears an expired signature',
	{ tag: '@contracts' },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.clock.install();
		await recipient(page, false);
		const trigger = page.getByRole('button', { name: 'Unterschrift Behandlung', exact: false });
		await trigger.press('Enter');
		const modal = page.getByRole('dialog', { name: 'Unterschrift Behandlung' });
		const pad = modal.locator('canvas');
		const b = (await pad.boundingBox())!;
		await page.mouse.move(b.x + 10, b.y + 10);
		await page.mouse.down();
		await page.mouse.move(b.x + 70, b.y + 50, { steps: 10 });
		await page.mouse.up();
		const ink = () => pad.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
		const original = await ink();
		for (const [width, height] of [
			[844, 390],
			[667, 320],
			[390, 844],
		]) {
			await page.setViewportSize({ width, height });
			await expect(modal).toBeInViewport({ ratio: 1 });
			expect(
				await modal.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1),
			).toBe(true);
			await expect(modal.getByRole('button', { name: 'Unterschrift übernehmen' })).toBeInViewport({ ratio: 1 });
			await expect.poll(ink).toBe(original);
		}
		await modal.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
		await expect(trigger).toBeFocused();
		await trigger.press('Enter');
		await expect(modal).toBeVisible();
		await page.clock.fastForward(61 * 60 * 1000);
		await expect(page.getByRole('heading', { name: /Unterschriftslink ist abgelaufen/ })).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.locator('canvas')).toHaveCount(0);
		await expect(page.getByRole('main')).not.toContainText('Testperson');
		await expect(page.getByRole('button', { name: 'Verbindlich unterschreiben' })).toHaveCount(0);
	},
);
