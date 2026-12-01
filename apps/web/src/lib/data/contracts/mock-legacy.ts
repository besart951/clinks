import { contractTextDocument, type ContractFieldDefinition, type ContractSignerRole } from '@clinks/domain/contracts';
import type { MockPhysioContracts } from '../mock-physio-contracts.ts';
import type { MockRecord, MockTemplate } from './mock-store.ts';
import type { Locale } from '@clinks/i18n-types/catalog';

export function legacyContracts(
	legacy: MockPhysioContracts,
	tenantId: string,
	locale: Locale,
	t: (key: string) => string,
) {
	const data = legacy.snapshot(tenantId),
		role: ContractSignerRole = {
			key: 'patient',
			label: t('ui.ws.physio.patient'),
			kind: 'external',
			order: 1,
			required: true,
		};
	const fields: ContractFieldDefinition[] = [
		{
			id: 'signature',
			type: 'signature',
			label: t('ui.ws.contract.field_signature'),
			roleKey: role.key,
			required: true,
		},
		{ id: 'place', type: 'place', label: t('ui.ws.contract.field_place'), roleKey: role.key, required: true },
	];
	const templates = data.templates.map((old): MockTemplate => {
		const version = {
			id: old.id,
			templateId: old.id,
			versionNumber: 1,
			documentJson: contractTextDocument(old.body),
			signerRoles: [role],
			fields,
			basePdfPageCount: null,
			basePdfSha256: null,
		};
		return {
			id: old.id,
			tenantId,
			scope: 'physio',
			kind: 'editor',
			title: old.title,
			description: '',
			locale,
			signingOrder: 'parallel',
			requireOtp: false,
			allowRecipientDecline: false,
			defaultExpiryHours: 24,
			currentVersionId: version.id,
			currentVersionNumber: 1,
			version,
			versions: [version],
			archived: !!old.retired,
			revision: old.revision,
		};
	});
	const contracts = data.contracts.map(({ summary: r, patientId, body }): MockRecord => {
		const id = r.id,
			signed = r.signedAt !== null;
		const auditEvents: MockRecord['auditEvents'] = [{ id, eventType: 'issued', createdAt: r.issuedAt, signerId: null }];
		if (r.signedAt)
			auditEvents.push({
				id: id.slice(0, -1) + (parseInt(id.slice(-1), 16) ^ 1).toString(16),
				eventType: 'signed',
				createdAt: r.signedAt,
				signerId: id,
			});
		return {
			id,
			tenantId,
			legacy: true,
			creator: null,
			practice: r.practiceName,
			partyId: patientId,
			scope: 'physio',
			kind: 'editor',
			title: r.title,
			locale,
			templateId: null,
			templateVersionId: null,
			createdAt: r.issuedAt,
			completedAt: r.signedAt,
			expiresAt: r.expiresAt,
			status: r.status,
			documentJson: contractTextDocument(body),
			order: 'parallel',
			roles: [role],
			fields,
			requireOtp: false,
			allowDecline: false,
			declineReason: null,
			links: [],
			auditEvents,
			signers: [
				{
					id,
					roleKey: role.key,
					roleLabel: role.label,
					kind: 'external',
					required: true,
					signingOrder: 1,
					signerName: r.patientName,
					signerEmail: null,
					status: signed ? 'signed' : r.status === 'revoked' ? 'revoked' : 'pending',
					place: null,
					signedAt: r.signedAt,
					token: '',
					values: {},
				},
			],
		};
	});
	return { templates, contracts };
}
