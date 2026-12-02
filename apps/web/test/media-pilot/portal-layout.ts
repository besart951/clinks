import { expect, type Page } from '@playwright/test';

export async function expectPlayerInsideCard(page: Page) {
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
