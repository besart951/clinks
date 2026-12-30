import { expect, it, vi } from 'vitest';
import { SpitexReportModel } from '../src/lib/features/spitex/report.svelte.ts';
import { reportSource } from './support/report.ts';

function ownReport() {
	const { source, env } = reportSource();
	const save = vi.fn();
	const model = new SpitexReportModel(
		{
			...source,
			api: env.api,
			platform: { files: { save } },
			i18n: { locale: 'de-CH', date: vi.fn(), dateTime: vi.fn(), format: vi.fn() },
			run: async (work) => work(),
		},
		{ anchor: '2026-11-21', span: 'week', own: true },
	);
	return { model, env, save };
}

it('does not export a previous tenant’s visits under a new account', async () => {
	const { model, env, save } = ownReport();
	vi.spyOn(env.api, 'myVisits').mockImplementationOnce(async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		return { visits: [], releases: [], clients: [], careContacts: [] };
	});
	await expect(model.excel()).rejects.toMatchObject({ code: 'unauthorized' });
	expect(save).not.toHaveBeenCalled();
	expect(model.busy).toBe(false);
});
it('starts one file and one read on a rapid double click', async () => {
	const { model, env, save } = ownReport();
	const list = vi.spyOn(env.api, 'myVisits');
	await Promise.all([model.excel(), model.excel()]);
	expect(save).toHaveBeenCalledTimes(1);
	expect(list).toHaveBeenCalledTimes(1);
	expect(model.busy).toBe(false);
});
