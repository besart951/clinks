import { expect, test } from '@playwright/test';
test.skip(!process.env.VITE_API_URL, 'Exercises the remote repository with synthetic provider responses');
test(
	'keeps returns pending and presents paid periods, receipts and cancellation on a phone',
	{ tag: '@media' },
	async ({ page }) => {
		const tenant = '01911111-1111-7111-8111-111111111111',
			id = '01922222-2222-7222-8222-222222222222';
		const row = {
			id,
			title: 'Testpass',
			seller: 'Testpraxis',
			amountRappen: 1900,
			units: 1,
			unit: 'month',
			status: 'pending',
			createdAt: '2030-03-01T10:00:00Z',
			periods: [] as { id: string; from: string; until: string; refunded: boolean; receipt: string }[],
			canCancel: false,
		};
		const base = '**/public/media/' + tenant + '/physio/orders';
		let cancellations = 0;
		await page.route(base, (route) => route.fulfill({ json: [row] }));
		await page.route(base + '/' + id + '/cancel', async (route) => {
			cancellations++;
			row.status = 'ending';
			row.canCancel = false;
			await route.fulfill({ status: 204 });
		});
		await page.goto('/#/media-account/' + tenant + '/physio/orders?payment=success');
		await expect(page.getByText('Zahlungsbestätigung ausstehend')).toBeVisible();
		await expect(page.getByRole('article')).toContainText('Monatlich wiederkehrend');
		await expect(page.getByRole('link', { name: 'Beleg öffnen' })).toHaveCount(0);
		row.status = 'active';
		row.canCancel = true;
		row.periods = [
			{
				id,
				from: '2030-03-01T10:00:00Z',
				until: '2030-04-01T10:00:00Z',
				refunded: false,
				receipt: 'https://pay.stripe.com/test/receipt',
			},
		];
		await page.getByRole('button', { name: 'Neu laden' }).click();
		await expect(page.getByRole('link', { name: 'Beleg öffnen' })).toHaveAttribute('href', row.periods[0]!.receipt);
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width: width!, height: height! });
			await expect(page.getByRole('button', { name: 'Abo kündigen' })).toBeVisible();
			expect(
				await page
					.locator('main')
					.last()
					.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('order-' + width + '.png') });
		}
		await page.getByRole('button', { name: 'Abo kündigen' }).click();
		expect(cancellations).toBe(0);
		await page.setViewportSize({ width: 320, height: 760 });
		const confirm = page.getByRole('button', { name: 'Zum Periodenende kündigen' });
		await expect(confirm).toBeVisible();
		expect(
			await confirm.evaluate(
				(el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth,
			),
		).toBe(true);
		await page.getByRole('button', { name: 'Zum Periodenende kündigen' }).click();
		await expect(page.getByText('Zum Periodenende gekündigt')).toBeVisible();
		expect(cancellations).toBe(1);
	},
);

test(
	'shows the order link in a team portal only when sales or its own previous orders make it relevant',
	{ tag: '@media' },
	async ({ page }) => {
		const tenantId = '01911111-1111-7111-8111-111111111111';
		let showOrders = false;
		await page.route('**/public/media/' + tenantId + '/spitex/viewer', (route) =>
			route.fulfill({ json: { tenantId, scope: 'spitex', viewerId: tenantId, linkedPatient: false, showOrders } }),
		);
		await page.goto('/#/media/viewer/' + tenantId + '/spitex');
		await expect(page.getByText('Sie sind angemeldet.')).toBeVisible();
		const link = page.getByRole('link', { name: 'Meine Videozugänge und Belege' });
		await expect(link).toHaveCount(0);
		showOrders = true;
		await page.reload();
		await expect(link).toBeVisible();
	},
);
