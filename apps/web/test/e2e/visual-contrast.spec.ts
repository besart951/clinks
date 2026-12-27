import { expect, test, type Locator } from '@playwright/test';
import { addContactField, signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses local demo data only.');

// Sample CSS colours (including color-mix) in sRGB. Only opaque, flat surfaces are supported.
async function contrast(node: Locator, property: 'color' | 'borderTopColor' = 'color') {
	return node.evaluate((element, property) => {
		const context = document.createElement('canvas').getContext('2d')!;
		const luminance = (color: string) => {
			context.clearRect(0, 0, 1, 1);
			context.fillStyle = color;
			context.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
			if (a !== 255) throw new Error('Expected opaque colour, got ' + color);
			const linear = (n: number) => {
				const v = n / 255;
				return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
		};
		let surface: Element | null = element;
		while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
		if (!surface) throw new Error('No opaque background');
		const fg = luminance(getComputedStyle(element)[property]);
		const bg = luminance(getComputedStyle(surface).backgroundColor);
		return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
	}, property);
}

for (const theme of ['dark', 'light']) {
	test(
		'keeps the unread count legible on the phone and desktop in ' + theme,
		{ tag: ['@layout', '@shell'] },
		async ({ page }) => {
			await signIn(page);
			if (theme === 'dark') await page.getByText('Dunkel', { exact: true }).first().click();
			for (const width of [1440, 390]) {
				await page.setViewportSize({ width, height: 844 });
				const alerts = page.getByRole(width === 390 ? 'link' : 'button', {
					name: /Benachrichtigungen, [1-9]\d* ungelesen/,
				});
				const count = alerts.getByText(/^\d+$/);
				await expect(count).toBeVisible();
				await expect.poll(() => contrast(count)).toBeGreaterThanOrEqual(4.5);
			}
		},
	);

	test(
		`keeps role counts and prescription warnings legible on a phone in ${theme}`,
		{ tag: ['@layout', '@settings', '@physio'] },
		async ({ page }) => {
			await signIn(page);
			if (theme === 'dark') await page.getByText('Dunkel', { exact: true }).first().click();
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto('/#/settings/roles');
			const count = page.getByRole('tab', { name: /Mitglieder/ }).getByText(/^\d+$/);
			await expect(count).toBeVisible();
			expect.soft(await contrast(count)).toBeGreaterThanOrEqual(4.5);

			await page.goto('/#/physio');
			await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().click();
			const summary = page.getByRole('region', { name: 'Auf einen Blick' });
			const warning = summary.getByRole('button', { name: /Keine aktive Verordnung/ });
			const label = warning.getByText('Verordnungen', { exact: true });
			await expect(label).toBeVisible();
			expect(await contrast(label)).toBeGreaterThanOrEqual(4.5);
		},
	);

	test(
		`distinguishes visit labels and outlines in the ${theme} calendar`,
		{ tag: ['@layout', '@calendar', '@spitex'] },
		async ({ page }, info) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			if (theme === 'dark') await page.getByText('Dunkel', { exact: true }).first().click();
			await page.goto('/#/spitex?date=2026-11-24');
			const grid = page.getByRole('grid');
			const visit = grid.getByRole('button', { name: /09:00–10:00 Laura Marti/ });
			const open = grid.getByRole('button', { name: /Margrit Fischer/ });
			await expect(visit).toHaveCSS('border-top-style', 'solid');
			await expect(open).toHaveCSS('border-top-style', 'dashed');
			for (const entry of [visit, open]) {
				await expect(entry).toHaveCSS('border-top-width', '1px');
				expect(await contrast(entry, 'borderTopColor')).toBeGreaterThanOrEqual(3);
			}
			for (const label of ['Laura Marti', '09:00']) {
				const text = visit.getByText(label, { exact: true });
				await expect(text).toBeVisible();
				expect(await contrast(text)).toBeGreaterThanOrEqual(4.5);
			}
			await page.screenshot({ path: info.outputPath('team-' + theme + '.png') });
		},
	);

	test(
		`keeps the reminder unit legible beside a disabled input in ${theme}`,
		{ tag: ['@layout', '@settings', '@mail'] },
		async ({ page }) => {
			await signIn(page);
			if (theme === 'dark') await page.getByText('Dunkel', { exact: true }).first().click();
			await page.goto('/#/settings/mail');
			const field = page.locator('[data-slot=input-group]').filter({ hasText: 'Std.' });
			const unit = field.getByText('Std.', { exact: true });
			await expect(unit).toHaveCount(1);
			for (const width of [1440, 390]) {
				await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
				await expect(field.getByRole('spinbutton')).toBeDisabled();
				await expect(unit).toBeVisible();
				await expect.poll(() => contrast(unit)).toBeGreaterThanOrEqual(4.5);
			}
		},
	);

	for (const width of [390, 1440]) {
		test(
			`checks form contrast and validation in ${theme} at ${width}px`,
			{ tag: ['@layout', '@contacts'] },
			async ({ page }, info) => {
				await signIn(page);
				if (theme === 'dark') await page.getByText('Dunkel', { exact: true }).first().click();
				await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
				await page.goto('/#/contacts?new=1');
				const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
				const save = form.getByRole('button', { name: 'Speichern' });
				await form.getByLabel('Nachname').fill('Muster');
				await addContactField(page, 'Adresse');
				await form.getByLabel('PLZ').fill('xx');
				await save.click();
				await expect(form.getByLabel('PLZ')).toHaveAttribute('aria-invalid', 'true');
				await expect(form.getByLabel('PLZ')).toBeFocused();
				const message = form.locator('[aria-live="polite"].text-destructive').first();
				await expect(message).toBeVisible();
				for (const target of [save, form.locator('label[for="c-last"]'), message]) {
					expect(await contrast(target)).toBeGreaterThanOrEqual(4.5);
				}
				await page.evaluate(() => document.fonts.ready.then(() => true));
				const name = `contact-error-${theme}-${width}.png`;
				if (process.env.CLINKS_VISUAL === '1') {
					await expect(form).toHaveScreenshot(name, {
						animations: 'disabled',
						caret: 'hide',
						maxDiffPixelRatio: 0.001,
					});
				} else {
					await info.attach(name, {
						body: await form.screenshot({ animations: 'disabled', caret: 'hide' }),
						contentType: 'image/png',
					});
				}
			},
		);
	}
}
