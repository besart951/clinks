import { signInOnDevice } from '../remote-access.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';

export function vacationTests() {
	test(
		'synchronises a vacation approval and cancellation across devices',
		{ tag: ['@time', '@sync'] },
		async ({ page, openDevice }) => {
			test.slow();
			const email = 'vacation-' + newId<string>() + '@example.ch';
			await physiotherapyTenant(email, 'Ferienplanung');
			await signInOnDevice(page, email);
			const second = await openDevice(email);
			await second.goto('/#/time?view=vacations');
			await page.goto('/#/time?view=vacations');
			const dialog = page.getByRole('dialog');
			// The practice also has its provisioner as a member, so open the person instead of taking the first one.
			await page.getByRole('row').getByRole('button', { name: 'Fritz Finanz' }).click({ timeout: 30000 });
			await dialog.getByRole('button', { name: 'Ferien eintragen' }).click();
			await dialog.getByLabel('Von', { exact: true }).fill('2027-03-01');
			await dialog.getByLabel('Bis', { exact: true }).fill('2027-03-02');
			await dialog.getByRole('button', { name: 'Ferien eintragen' }).click();
			await expect(dialog).toBeHidden({ timeout: 15000 });
			for (const device of [page, second]) {
				const year = device
					.getByRole('main')
					.getByRole('strong')
					.filter({ hasText: /^20[0-9]{2}$/ })
					.first();
				const delta = 2027 - Number(await year.innerText());
				for (let i = 0; i < Math.abs(delta); i++)
					await device.getByRole('button', { name: delta > 0 ? 'Weiter' : 'Zurück', exact: true }).click();
			}
			const row = second.getByRole('row').filter({ hasText: 'Fritz Finanz' });
			await expect(row.getByRole('cell', { name: '23', exact: true })).toBeVisible({ timeout: 30000 });
			await row.getByRole('button', { name: 'Fritz Finanz' }).click();
			const sheet = second.getByRole('dialog');
			await sheet.getByRole('button', { name: 'Ferien stornieren' }).click();
			await sheet.getByLabel('Begründung').fill('Verschoben');
			await sheet.getByRole('button', { name: 'Ferien stornieren' }).click();
			await expect(sheet).toBeHidden();
			await expect(
				page.getByRole('row').filter({ hasText: 'Fritz Finanz' }).getByRole('cell', { name: '23', exact: true }),
			).toHaveCount(0, { timeout: 30000 });
		},
	);
}
