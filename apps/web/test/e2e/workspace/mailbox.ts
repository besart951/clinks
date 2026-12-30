import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function mailboxTests() {
	test(
		'acts on mails from the list: hover buttons, Ctrl-click, right-click and undo',
		{ tag: '@mail' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/mail');
			const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
			const first = rows.nth(0);
			const second = rows.nth(1);
			// Hovering shows the buttons for the row; starring needs no opening.
			await first.hover();
			await first.getByRole('button', { name: 'Markieren', exact: true }).click();
			await expect(first.getByRole('button', { name: 'Markierung entfernen' })).toHaveAttribute('aria-pressed', 'true');
			// A click opens the mail beside the list; Ctrl-click adds a second one and the bar for both appears.
			await first.getByRole('button').first().click();
			await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible();
			await second
				.getByRole('button')
				.first()
				.click({ modifiers: ['ControlOrMeta'] });
			const bar = page.getByRole('region', { name: 'Auswahl' });
			await expect(bar).toContainText('2 ausgewählt');
			await bar.getByRole('button', { name: 'Archivieren' }).click();
			await expect(page.getByText('2 Mails verschoben nach Archiv')).toBeVisible();
			await expect(bar).toBeHidden();
			await page.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(page.getByText('Rückgängig gemacht')).toBeVisible();
			// Right-click: the same actions as a menu.
			await rows.nth(0).click({ button: 'right' });
			await expect(page.getByRole('menuitem', { name: 'Antworten' })).toBeVisible();
			await page.keyboard.press('Escape');
			// Ctrl+A selects every mail of the folder, Escape clears the selection.
			await rows.nth(0).getByRole('button').first().focus();
			await page.keyboard.press('ControlOrMeta+a');
			await expect(bar).toContainText(`${await rows.count()} ausgewählt`);
			await page.keyboard.press('Escape');
			await expect(bar).toBeHidden();
		},
	);

	test(
		'works the mail and the files with the keyboard and lists the keys under «?»',
		{ tag: ['@mail', '@documents', '@shell'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/mail');
			const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
			await expect(rows.first()).toBeVisible();
			const count = await rows.count();
			// ↓ opens the first mail, S stars it, E archives it.
			await page.keyboard.press('ArrowDown');
			await expect(rows.first().getByRole('button').first()).toBeFocused();
			await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible();
			const star = page.getByRole('article').getByRole('button', { name: /^(Markieren|Markierung entfernen)$/ });
			const wasStarred = (await star.getAttribute('aria-pressed')) === 'true';
			await page.keyboard.press('s');
			await expect(star).toHaveAttribute('aria-pressed', String(!wasStarred));
			await page.keyboard.press('e');
			await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
			await expect(rows).toHaveCount(count - 1);
			await page.keyboard.press('?');
			const overview = page.getByRole('dialog', { name: 'Tastenkürzel' });
			await expect(overview.getByRole('region', { name: 'Auf dieser Seite' })).toContainText('Antworten');
			await page.keyboard.press('Escape');

			await page.goto('/#/documents');
			await page
				.getByRole('button', { name: /^Formulare/ })
				.first()
				.click();
			const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
			await expect(files.first()).toBeVisible();
			await page.getByRole('heading', { level: 1 }).click();
			await page.keyboard.press('ArrowDown');
			await expect(files.first().getByRole('button').first()).toHaveAttribute('aria-current', 'true');
			await page.keyboard.press('F2');
			await expect(page.getByRole('dialog', { name: 'Umbenennen' })).toBeVisible();
			await page.keyboard.press('Escape');
			// Backspace goes up to the parent folder.
			await page.getByRole('heading', { level: 1 }).click();
			await page.keyboard.press('Backspace');
			await expect(page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button')).toHaveCount(1);
		},
	);

	test(
		'answers right under the conversation and drags mails onto a folder or a task',
		{ tag: ['@mail', '@planner'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/mail');
			const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
			await rows.first().getByRole('button').first().click();
			const reader = page.getByRole('article').first();
			const reply = page.getByRole('form', { name: 'Antworten' });
			await reply.getByRole('textbox').fill('Danke, bis dann.');
			await reply.getByRole('textbox').press('ControlOrMeta+Enter');
			await expect(page.getByText('Mail gesendet')).toBeVisible();
			// The answer joins the conversation: the earlier mail folds, the answer is open.
			await expect(page.getByText(/^2 Mails im Verlauf$/)).toBeVisible();
			await expect(reader.page().getByText('Danke, bis dann.')).toBeVisible();

			// Dragging a mail onto «Archiv» moves it; while dragging, «Als Aufgabe» appears as a target too.
			const count = await rows.count();
			await rows
				.nth(1)
				.dragTo(page.getByRole('navigation', { name: 'Ordner' }).getByRole('button', { name: 'Archiv' }));
			await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
			await expect(rows).toHaveCount(count - 1);
			// The target only exists once the drag started, so the mouse is moved by hand.
			await rows.nth(1).hover();
			await page.mouse.down();
			await page.mouse.move(400, 300, { steps: 5 });
			const task = page.getByRole('navigation', { name: 'Ordner' }).getByText('Als Aufgabe', { exact: true });
			const box = (await task.boundingBox())!;
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
			await page.mouse.up();
			await expect(page.getByText('Aufgabe aus Mail erstellt')).toBeVisible();
		},
	);

	test(
		'filters the search, snoozes a mail until tomorrow and shows what CLinks knows about the sender',
		{ tag: ['@mail', '@contacts'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/mail');
			const folders = page.getByRole('navigation', { name: 'Ordner' });
			const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
			await expect(rows.first()).toBeVisible();
			const unread = Number(
				await folders
					.getByRole('button', { name: /^Posteingang/ })
					.innerText()
					.then((text) => text.match(/\d+/)?.[0] ?? '0'),
			);
			await page.getByRole('searchbox', { name: 'Mails durchsuchen' }).fill('ist:ungelesen');
			await expect(page.getByText(/^Filter: von:/)).toBeVisible();
			await expect(rows).toHaveCount(unread);
			await page.getByRole('searchbox', { name: 'Mails durchsuchen' }).fill('');

			// Später erinnern: out of the inbox, under «Zurückgestellt» until tomorrow.
			const count = await rows.count();
			await rows.first().click({ button: 'right' });
			await page.getByRole('menuitem', { name: 'Später erinnern' }).click();
			await page.getByRole('menuitem', { name: /^Morgen früh/ }).click();
			await expect(page.getByText(/^Zurückgestellt bis /)).toBeVisible();
			await expect(rows).toHaveCount(count - 1);
			await folders.getByRole('button', { name: /^Zurückgestellt/ }).click();
			const snoozed = page.getByRole('list', { name: 'Zurückgestellt' }).getByRole('listitem');
			await expect(snoozed).toHaveCount(1);
			await snoozed.first().hover();
			await snoozed.first().getByRole('button', { name: 'Jetzt zurückholen' }).click();
			await expect(page.getByText('Zurück im Ordner')).toBeVisible();

			// The sender's name in an open mail opens a card about them.
			await folders.getByRole('button', { name: /^Posteingang/ }).click();
			await rows.first().getByRole('button').first().click();
			await page.getByRole('article').first().locator('[data-slot="hover-card-trigger"]').first().hover();
			await expect(page.getByRole('group', { name: /^Über / })).toBeVisible();
		},
	);
}
