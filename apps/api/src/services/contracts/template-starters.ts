import type { StarterSelection } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { missingStarters } from '@clinks/domain/contract-starters';
import { contractScopeAccess } from '@clinks/domain/contracts';
import { roleGrants } from '@clinks/domain/permissions';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { activeRole, type MemberScope } from '../permissions.ts';
import { lockKey } from './common.ts';
async function writableScopes(tx: Tx, scope: MemberScope) {
	const role = await activeRole(tx, scope.tenantId, scope.userId);
	const tenant = await tx
		.selectFrom('tenants')
		.select('enabledModules')
		.where('id', '=', scope.tenantId)
		.executeTakeFirstOrThrow();
	return Object.values(contractScopeAccess).filter(
		(right) => roleGrants(role, right.write) && (!right.module || tenant.enabledModules.includes(right.module)),
	);
}
export async function requireTemplateEditor(tx: Tx, scope: MemberScope) {
	if (!(await writableScopes(tx, scope)).length) throw forbidden();
}
export async function seedTemplates(tx: Tx, scope: MemberScope, selection?: StarterSelection) {
	await lockKey(tx, 'contract-starters:' + scope.tenantId);
	const rights = await writableScopes(tx, scope);
	if (!rights.length) throw forbidden();
	const existing = await tx
		.selectFrom('contractTemplates')
		.select(['starterKey', 'locale'])
		.where('starterKey', 'is not', null)
		.execute();
	const installed = new Set(existing.map((t) => t.starterKey + ':' + t.locale));
	const starters = missingStarters(installed, (scope) => rights.includes(contractScopeAccess[scope]), selection);
	for (const starter of starters) {
		const id = uuid(),
			version = uuid();
		await tx
			.insertInto('contractTemplates')
			.values({
				id,
				tenantId: scope.tenantId,
				title: starter.title,
				starterKey: starter.key,
				locale: starter.locale,
				kind: 'editor',
				scope: starter.scope,
				currentVersionId: version,
			})
			.execute();
		await tx
			.insertInto('contractTemplateVersions')
			.values({
				id: version,
				tenantId: scope.tenantId,
				templateId: id,
				versionNumber: 1,
				documentJson: starter.documentJson,
				signerRoles: JSON.stringify(starter.signerRoles),
				fields: JSON.stringify(starter.fields),
				createdBy: scope.userId,
			})
			.execute();
	}
	return { created: starters.length };
}
