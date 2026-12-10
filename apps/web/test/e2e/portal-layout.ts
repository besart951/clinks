/** A program card in the media portal keeps all its content inside, also with long titles on a phone. */
import { expect, type Page } from '@playwright/test';

export async function expectInsideProgramCard(page: Page, content = page.locator('video')) {
	const card = page.getByRole('article').filter({ has: content });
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
