import { type StarterSelection, templateInput, versionDto } from '@clinks/contracts/contracts';
import { contractScopes } from '@clinks/domain/contracts';
import { missingStarters, starterKey } from '@clinks/domain/contract-starters';
import { newId } from '@clinks/domain/ids';
import type { ContractDemoStore } from './store.ts';

export function requireEditor(store: ContractDemoStore) {
	if (!contractScopes.some((scope) => store.can(scope, 'write'))) throw store.error('forbidden');
}

export function installTemplates(store: ContractDemoStore, selection?: StarterSelection) {
	const { tenantId } = store.caller();
	requireEditor(store);
	const state = store.read();
	const installed = new Set(state.templates.flatMap((t) => (t.tenantId === tenantId && t.seed ? [t.seed] : [])));
	const starters = missingStarters(installed, (scope) => store.can(scope, 'write'), selection);
	for (const starter of starters) {
		const seed = starterKey(starter);
		const id = newId<string>();
		const version = versionDto.parse({
			...starter,
			id: newId(),
			templateId: id,
			versionNumber: 1,
			basePdfPageCount: null,
			basePdfSha256: null,
		});
		state.templates.push({
			...templateInput.parse({ ...starter, kind: 'editor' }),
			id,
			tenantId,
			seed,
			revision: 1,
			archived: false,
			currentVersionId: version.id,
			currentVersionNumber: 1,
			version,
			versions: [version],
		});
	}
	if (starters.length) store.write(state);
	return { created: starters.length };
}
