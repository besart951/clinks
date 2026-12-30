import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
import { failOnCspViolations } from './csp-guard.ts';

failOnCspViolations();

async function taskBoard(page: Page) {
	await page.setViewportSize({ width: 1800, height: 980 });
	if (process.env.VITE_API_URL) {
		const { openTaskWorkspace } = await import('./remote-planner.ts');
		await openTaskWorkspace(page);
	} else {
		await signIn(page);
		await page.goto('/#/planner');
	}
	const todo = page.getByRole('region', { name: 'Zu erledigen' });
	const doing = page.getByRole('region', { name: 'In Arbeit' });
	const card = todo.getByRole('listitem').first();
	const title = (await card.locator('.line-clamp-2').innerText()).trim();
	const from = (await card.boundingBox())!;
	const to = (await doing.getByRole('list').boundingBox())!;
	await page.mouse.move(from.x + 20, from.y + 20);
	return { card, title, todo, doing, to };
}

test('lands a card on the first movement across columns', { tag: '@planner' }, async ({ page }) => {
	const { title, todo, doing, to } = await taskBoard(page);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + 10);
	await page.mouse.up();
	await expect(doing.getByRole('button', { name: title })).toBeVisible();
	await expect(todo.getByRole('button', { name: title })).toHaveCount(0);
});

test('losing pointer capture aborts a move and the next drag works', { tag: '@planner' }, async ({ page }) => {
	const { title, card, doing, to } = await taskBoard(page);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 5 });
	await expect(card).toHaveAttribute('data-lifted', '');
	await page.locator('[data-board]').evaluate((board) => {
		board.addEventListener(
			'pointermove',
			(event) => {
				if (event instanceof PointerEvent) board.releasePointerCapture(event.pointerId);
			},
			{ once: true },
		);
	});
	await page.mouse.move(to.x + to.width / 2, to.y + 15, { steps: 2 });
	await expect(page.locator('[data-lifted], [data-board-dragging]')).toHaveCount(0);
	await page.mouse.up();
	await expect(doing.getByRole('button', { name: title })).toHaveCount(0);
	await card.hover({ position: { x: 20, y: 20 } });
	const destination = (await doing.getByRole('list').boundingBox())!;
	await page.mouse.down();
	await page.mouse.move(destination.x + destination.width / 2, destination.y + 10, { steps: 4 });
	await page.mouse.up();
	await expect(doing.getByRole('button', { name: title })).toBeVisible();
});

test('cancels a held touch before lifting and leaves the card clickable', { tag: '@planner' }, async ({ page }) => {
	const { card } = await taskBoard(page);
	const touch = { pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0 };
	await card.dispatchEvent('pointerdown', touch);
	await expect(card).toHaveAttribute('data-armed', '');
	await card.dispatchEvent('pointercancel', touch);
	await expect(card).not.toHaveAttribute('data-armed', '');
	await card.getByRole('button').click();
	await expect(page.getByRole('dialog')).toBeVisible();
});

test('cancels the drop outside the board and on Escape', { tag: '@planner' }, async ({ page }) => {
	const { card, title, doing, to, todo } = await taskBoard(page);
	for (const action of ['leave', 'escape']) {
		await card.hover();
		await page.mouse.down();
		await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 5 });
		await expect(card).toHaveAttribute('data-lifted', '');
		if (action === 'leave') await page.mouse.move(40, 40);
		else await page.keyboard.press('Escape');
		await page.mouse.up();
		await expect(page.locator('[data-lifted], [data-board-dragging]')).toHaveCount(0);
		await expect(doing.getByRole('button', { name: title })).toHaveCount(0);
		await expect(todo.getByRole('button', { name: title })).toBeVisible();
	}
});
