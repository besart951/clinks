import { newId } from '@clinks/domain/ids';
import { expect, type Page } from '@playwright/test';
import { api } from './remote-http.ts';
import { provisionWorkspace, signInOnDevice } from './remote-access.ts';

/** One account per gesture so an earlier drag can never change the starting column. */
export async function openTaskWorkspace(page: Page) {
	const { token, email } = await provisionWorkspace('Planung', 'planner');
	const ops = ['todo', 'todo', 'in_progress'].map((status, index) => ({
		op: 'PUT',
		table: 'tasks',
		id: newId<string>(),
		data: {
			title: 'Rückruf ' + (index + 1),
			description: '',
			status,
			priority: 'medium',
			assignee_ids: [],
			due_date: null,
			labels: [],
			sort_order: index + 1,
			party_id: null,
			checklist: [],
		},
	}));
	await api('POST', '/sync/write', { token, body: { ops } });
	await signInOnDevice(page, email);
	await page.goto('/#/planner');
	await expect(page.getByRole('region', { name: 'Zu erledigen' }).getByRole('listitem')).toHaveCount(2, {
		timeout: 30_000,
	});
	await expect(page.getByRole('region', { name: 'In Arbeit' }).getByRole('listitem')).toHaveCount(1);
}
