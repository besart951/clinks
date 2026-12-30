import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
import { failOnCspViolations } from './csp-guard.ts';
failOnCspViolations();
test(
	'opens a receipt from the phone expense list and keeps a dismissed preview closed',
	{ tag: ['@finance', '@documents', '@sync'] },
	async ({ page }) => {
		if (process.env.VITE_API_URL) {
			const { provisionWorkspace, signInOnDevice } = await import('./remote-access.ts');
			const { email } = await provisionWorkspace('Ausgaben', 'finance');
			await signInOnDevice(page, email);
		} else await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/finance/expenses');
		await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
		const sheet = page.getByRole('dialog');
		await sheet.locator('#e-description').fill('Büromaterial mit Beleg');
		const amount = sheet.locator('#e-amount');
		await amount.fill('21474836.48');
		await sheet.locator('input[type=file]').setInputFiles({
			name: 'beleg.png',
			mimeType: 'image/png',
			buffer: Buffer.from(
				'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAOURh6sAAAAASUVORK5CYII=',
				'base64',
			),
		});
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(amount).toBeFocused();
		await expect(sheet.getByText(/höchstens CHF 21/)).toBeVisible();
		await expect(sheet.getByText('beleg.png')).toBeVisible();
		await amount.fill('16.50');
		const submit = sheet.getByRole('button', { name: 'Speichern' });
		if (process.env.VITE_API_URL) {
			const [saved] = await Promise.all([
				page.waitForResponse(
					(response) =>
						response.url().endsWith('/sync/write') &&
						response.request().postData()?.includes('Büromaterial mit Beleg') === true,
					{ timeout: 30_000 },
				),
				submit.click(),
			]);
			expect(saved.status()).toBe(200);
			const { ops } = saved.request().postDataJSON() as { ops: { id: string; data: { targets: string } }[] };
			expect(ops).toHaveLength(2);
			const [file, expense] = ops;
			expect(file).toMatchObject({ table: 'documents', op: 'PUT' });
			expect(expense).toMatchObject({ table: 'expenses', op: 'PUT', data: { receipt_id: file.id, amount: 1650 } });
			expect(JSON.parse(file.data.targets)).toEqual([{ kind: 'expense', id: expense.id }]);
			await page.reload();
		} else await submit.click();
		const receipt = page
			.getByRole('row')
			.filter({ hasText: 'Büromaterial mit Beleg' })
			.getByRole('button', { name: 'Beleg anzeigen' });
		await receipt.click();
		const preview = page.getByRole('dialog', { name: 'beleg.png' });
		await expect(preview.getByRole('img', { name: 'beleg.png' })).toBeVisible();
		const [download] = await Promise.all([
			page.waitForEvent('download'),
			preview.getByRole('button', { name: 'Herunterladen' }).click(),
		]);
		expect(download.suggestedFilename()).toBe('beleg.png');
		expect(await download.failure()).toBeNull();
		await page.keyboard.press('Escape');
		await page.evaluate(() => {
			// Every receipt first checks the offline copy, including an inline demo image.
			const match = Cache.prototype.match;
			Cache.prototype.match = async function (request, options) {
				const url = new URL(request instanceof Request ? request.url : request.toString(), location.href);
				if (!url.pathname.startsWith('/offline/')) return match.call(this, request, options);
				Cache.prototype.match = match;
				document.documentElement.dataset.previewRead = 'waiting';
				await new Promise<void>((resolve) =>
					window.addEventListener('resume-preview', () => resolve(), { once: true }),
				);
				const response = await match.call(this, request, options);
				document.documentElement.dataset.previewRead = 'finished';
				return response;
			};
		});
		await receipt.click();
		await expect(page.getByRole('dialog')).toContainText('Vorschau');
		await expect(page.locator('html')).toHaveAttribute('data-preview-read', 'waiting');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.evaluate(() => window.dispatchEvent(new Event('resume-preview')));
		await expect(page.locator('html')).toHaveAttribute('data-preview-read', 'finished');
		await expect(page.getByRole('dialog')).toHaveCount(0);
	},
);
