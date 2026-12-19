import { expect, test, type Locator } from '@playwright/test';
import { addContactField, signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses local demo data only.');

// These controls use opaque foregrounds over flat surfaces. Fail explicitly on an unsupported colour.
async function contrast(node: Locator) {
	return node.evaluate((element) => {
		const luminance = (color: string) => {
			const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
			if (!rgb) throw new Error('Expected opaque sRGB, got ' + color);
			const linear = (n: string) => {
				const v = Number(n) / 255;
				return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * linear(rgb[1]!) + 0.7152 * linear(rgb[2]!) + 0.0722 * linear(rgb[3]!);
		};
		let surface: Element | null = element;
		while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
		if (!surface) throw new Error('No opaque background');
		const fg = luminance(getComputedStyle(element).color);
		const bg = luminance(getComputedStyle(surface).backgroundColor);
		return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
	});
}

for (const theme of ['dark', 'light']) {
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
