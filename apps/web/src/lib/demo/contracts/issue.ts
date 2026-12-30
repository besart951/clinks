import { issueContract } from '@clinks/contracts/contracts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { contractSnapshot } from '@clinks/domain/contract-context';
import {
	completeContractTerms,
	matchContractSigners,
	resolveContractSigners,
	validContractIssueOptions,
	type ContractSignerRole,
} from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import type { IssueRequest } from '../../data/contracts/repositories.ts';
import { demoPlaceholderContext } from './context.ts';
import { activate, effectiveStatus, openRecord, practiceDemo } from './signing.ts';
import { ContractDemoStore, audit, token, type MockRecord } from './store.ts';

function demoSigners(
	store: ContractDemoStore,
	roles: readonly ContractSignerRole[],
	requireOtp: boolean,
	{ signers, delivery }: IssueRequest,
) {
	const { tenantId } = store.caller();
	const assignments = matchContractSigners(roles, signers, requireOtp || delivery === 'email');
	if (!assignments) throw store.error('validation');
	const memberIds = new Set(
		store.db
			.table('memberships')
			.filter((m) => m.tenantId === tenantId && m.status === 'active')
			.map((m) => m.userId),
	);
	const emails = new Map(
		store.db
			.table('users')
			.filter((u) => memberIds.has(u.id))
			.map((u) => [u.id, u.email]),
	);
	const parties = new Set(
		store.db
			.table('parties')
			.filter((p) => p.tenantId === tenantId)
			.map((p) => p.id),
	);
	const resolved = resolveContractSigners(assignments, emails, parties);
	if (!resolved) throw store.error('validation');
	return resolved.map(({ role, signer, email }) => ({
		id: newId(),
		roleKey: role.key,
		roleLabel: role.label,
		kind: role.kind,
		required: role.required,
		signingOrder: role.order,
		signerName: signer.signerName,
		signerEmail: email,
		userId: signer.userId,
		partyId: signer.partyId,
		status: 'waiting' as const,
		place: null,
		signedAt: null,
		token: token(),
		values: {},
	}));
}

export function availableLinks(r: MockRecord) {
	if (!openRecord(r) || effectiveStatus(r) === 'expired') return [];
	return r.links.filter((l) => r.signers.some((s) => s.roleKey === l.roleKey && s.status === 'pending'));
}

export function issueDemoContract(store: ContractDemoStore, request: IssueRequest) {
	const input = issueContract.parse(request),
		s = store.read(),
		t = store.template(s, input.templateId, 'write'),
		v = t.version;
	const { tenantId, userId } = store.caller();

	if (!v || t.archived) throw store.error();
	if (!validContractIssueOptions(t, input)) throw store.error('validation');
	if (input.linkDocument && !store.context.can('documents.write')) throw store.error('forbidden');
	const id = store.receipt(s, 'issue', input.requestId, input, () => {
		const party = store.db.table('parties').find((p) => p.tenantId === tenantId && p.id === input.partyId),
			practice = store.db.table('tenants').find((p) => p.id === tenantId);
		if (!party || !practice || party.archived) throw store.error();
		const now = new Date();
		const document = input.documentJsonOverride ?? v.documentJson;
		if (!completeContractTerms(document, input.terms)) throw store.error('validation');

		const context = demoPlaceholderContext(store, practice, party.id, t.scope, now);
		const record: MockRecord = {
			id: newId(),
			tenantId,
			creator: userId,
			partyId: party.id,
			practice: practice.name,
			logo: document?.attrs?.showLogo ? practice.logoDataUrl : null,
			kind: t.kind,
			scope: t.scope,
			title: t.title,
			locale: t.locale,
			templateId: t.id,
			templateVersionId: v.id,
			status: 'pending',
			createdAt: now.toISOString(),
			completedAt: null,
			expiresAt: new Date(now.getTime() + t.defaultExpiryHours * 3600000).toISOString(),
			fields: v.fields,

			documentJson: contractSnapshot(document, context, input.terms),
			order: t.signingOrder,
			roles: v.signerRoles,
			allowDecline: t.allowRecipientDecline,
			requireOtp: t.requireOtp,
			declineReason: null,
			links: [],
			signers: demoSigners(store, v.signerRoles, t.requireOtp, input),
			auditEvents: [],
		};
		activate(record);
		audit(record, 'issued');
		if (input.practiceSignature) practiceDemo(store, record, input.practiceSignature);
		for (const signer of record.signers.filter((v) => v.kind === 'external' && input.delivery !== 'email')) {
			record.links.push({
				roleKey: signer.roleKey,
				url: webLink(
					location.href,
					publicRoutes.contractSign(signer.token) + (input.delivery === 'kiosk' ? '?kiosk=1' : ''),
				),
			});
		}
		s.contracts.push(record);
		return record.id;
	});
	store.write(s);
	const r = store.record(s, id, 'read');
	return { id, links: availableLinks(r) };
}
