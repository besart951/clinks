import { contractScopeAccess, type ContractScope } from '@clinks/domain/contracts';
import { type RequestContext } from '../../data/repository.ts';

/** What the demo's contracts know about a party, for its removal and a merge. */
export interface DemoContractArchive {
	scopesForParty(tenant: string, id: string): ContractScope[];
	mergePatient(tenant: string, id: string, source: string): void;
}

export function mayMoveContracts(scopes: ContractScope[], context: RequestContext) {
	return scopes.every((scope) => {
		const { module, read, write } = contractScopeAccess[scope];
		return (!module || context.booked(module)) && context.can(read) && context.can(write);
	});
}
