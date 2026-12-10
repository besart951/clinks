import { contractScopeAccess, contractScopes, type ContractScope } from '@clinks/domain/contracts';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
type Access = { can: (p: Permission) => boolean; hasModule: (m: ModuleKey) => boolean };
export function canAccessContracts(session: Access, scope: ContractScope, mode: 'read' | 'write' = 'read') {
	const { module, ...access } = contractScopeAccess[scope];
	return (!module || session.hasModule(module)) && session.can(access[mode]);
}
export const contractAreas = (session: Access, mode: 'read' | 'write' = 'read') =>
	contractScopes.filter((s) => canAccessContracts(session, s, mode));
export const scopeLabel = (s: ContractScope) => `ui.ws.contract.scope_${s}`;
export const statusLabel = (s: string) => `ui.ws.contract.status_${s}`;
export const fieldLabel = (s: string) => `ui.ws.contract.field_${s}`;
