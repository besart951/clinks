import { expect, type Page } from '@playwright/test';

// A dashboard URL alone does not mean the new workspace has mounted. Navigate within the signed-in app.
export async function openDirectory(page: Page, name: 'Kontakte' | 'Dokumente') {
	const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
	await navigation.getByRole('link', { name, exact: true }).click();
	await expect(page.getByRole('main').getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}
