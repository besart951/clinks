import { api } from '../remote-http.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';

export function documentLinkTests() {
	test('checks the public file grant again after previewing a document', { tag: '@documents' }, async ({ page }) => {
		const token = await physiotherapyTenant('document-' + newId<string>() + '@example.ch', 'Praxis Text');
		const { user } = await api<{ user: { id: string } }>('GET', '/me', { token });
		const id = newId<string>();
		await api('POST', '/sync/write', {
			token,
			body: {
				ops: [
					{
						op: 'PUT',
						table: 'documents',
						id,
						data: {
							name: 'Bericht.txt',
							mime_type: 'text/plain',
							size: 7,
							data_url: 'data:text/plain;base64,QmVyaWNodA==',
							targets: '[]',
							uploaded_by: user.id,
						},
					},
				],
			},
		});
		const grant = await api<{ url: string; id: string }>('POST', '/documents/' + id + '/shares', {
			token,
			body: { days: 7 },
		});
		await page.goto('/' + new URL(grant.url).hash);
		await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
		await expect(page.getByRole('dialog').locator('pre')).toHaveText('Bericht');
		await page.keyboard.press('Escape');
		await api('DELETE', '/document-shares/' + grant.id, { token });
		await page.getByRole('button', { name: 'Herunterladen' }).click();
		await expect(page.getByRole('heading', { name: 'Link nicht verfügbar' })).toBeVisible();
		await expect(page.getByRole('main')).not.toContainText('Bericht.txt');
	});
}
