import type { IssueContract } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { validContractIssueOptions } from '@clinks/domain/contracts';
import { uuid } from '../../crypto.ts';
import type { Caller, WithConfig, WithSecrets } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import { requirePermission } from '../permissions.ts';
import { auditEvent, handoffUrl, invalid, listSigners, missing, requireWrite, reserve } from './common.ts';
import { insertContract } from './issue-document.ts';
import { insertSigners, resolveSigners } from './issue-signers.ts';
import { practiceSign } from './practice-signature.ts';
import type { SignatureServices } from './sealing.ts';
import { activateSigners } from './workflow.ts';

type IssueScope = MemberScope | { tenantId: string; userId: null; origin: 'booking' };
export type IssueServices = SignatureServices;

export async function links(tx: Tx, services: WithConfig<'WEB_ORIGIN'> & WithSecrets<'deriveToken'>, id: string) {
	const signers = await listSigners(tx, id);
	return signers
		.filter((s) => s.kind === 'external' && s.status === 'pending' && s.delivery !== 'email')
		.map((s) => ({ roleKey: s.roleKey, url: handoffUrl(services, id, s.id) }));
}

async function loadTemplate(tx: Tx, scope: IssueScope, input: IssueContract) {
	const template = await tx
		.selectFrom('contractTemplates')
		.selectAll()
		.where('id', '=', input.templateId)
		.where('tenantId', '=', scope.tenantId)
		.forShare()
		.executeTakeFirst();
	if (!template || !template.currentVersionId || template.archived) throw missing();

	if (scope.userId !== null) {
		await requireWrite(tx, scope, template.scope);
	} else if (scope.origin !== 'booking' || template.scope !== 'physio' || input.practiceSignature) throw invalid();
	if (!validContractIssueOptions(template, input)) throw invalid();
	if (input.linkDocument && scope.userId !== null)
		await requirePermission(tx, scope.tenantId, scope.userId, 'documents.write');
	return { ...template, currentVersionId: template.currentVersionId };
}

export async function issueContractFromTemplate(
	tx: Tx,
	services: IssueServices,
	scope: IssueScope,
	input: IssueContract,
	caller: Caller,
) {
	const template = await loadTemplate(tx, scope, input);
	const receipt =
		scope.userId !== null ? await reserve(tx, scope, 'issue', input.requestId, input) : { id: uuid(), replay: false };
	if (receipt.replay) return { id: receipt.id, links: await links(tx, services, receipt.id) };
	const version = await tx
		.selectFrom('contractTemplateVersions')
		.selectAll()
		.where('id', '=', template.currentVersionId)

		.where('templateId', '=', template.id)
		.executeTakeFirstOrThrow();

	const signers = await resolveSigners(tx, scope.tenantId, version.signerRoles, template.requireOtp, input);
	const now = services.now();
	const row = await insertContract(tx, services.pdf, { id: receipt.id, template, version, input, scope, now });
	await insertSigners(tx, services, row, signers, input.delivery, now);
	await auditEvent(tx, row, 'issued', { actorUserId: scope.userId ?? undefined, at: now });
	await activateSigners(tx, services, row);

	if (input.practiceSignature && scope.userId !== null)
		await practiceSign(tx, services, row, scope, input.practiceSignature, caller);
	return { id: row.id, links: await links(tx, services, row.id) };
}
