import { contractStarterTemplates } from '@clinks/domain/contract-starters';
import type { ContractScope } from '@clinks/domain/contracts';
import type { Workspace } from '#lib/workspace-context.ts';
import { contractAreas } from './access.ts';

type DefaultTemplatesContext = Pick<Workspace, 'run'> & {
	readonly contractTemplatesRepo: Pick<Workspace['contractTemplatesRepo'], 'list' | 'seed'>;
	readonly i18n: Pick<Workspace['i18n'], 'locale'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule' | 'tenantId'>;
};

/** Also cover existing organisations with their own templates. The server remembers archived starters. */
export async function templatesWithDefaults(workspace: DefaultTemplatesContext, scope?: ContractScope) {
	const { contractTemplatesRepo: repo, session } = workspace;
	const tenant = session.tenantId;
	const locale = workspace.i18n.locale === 'de-CH' ? 'de-CH' : 'en-US';
	let rows = await repo.list(scope);
	if (tenant !== session.tenantId) return [];
	const writable = contractAreas(session, 'write');
	const installed = new Set(rows.filter((row) => row.locale === locale).map((row) => row.starterKey));
	const keys = contractStarterTemplates
		.filter(
			(t) =>
				t.locale === locale &&
				t.scope !== 'general' &&
				(!scope || t.scope === scope) &&
				writable.includes(t.scope) &&
				!installed.has(t.key),
		)
		.map((t) => t.key);
	if (keys.length) {
		const result = await workspace.run(() => repo.seed({ locale, keys }));
		if (result && tenant === session.tenantId) rows = await repo.list(scope);
	}
	if (tenant !== session.tenantId) return [];
	// Keep the organisation's own templates within reach even with the full library installed.
	return rows.toSorted((a, b) => Number(!!a.starterKey) - Number(!!b.starterKey));
}
