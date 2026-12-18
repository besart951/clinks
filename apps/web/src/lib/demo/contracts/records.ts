import { demoPlaceholderContext } from './context.ts';
import { newId } from '@clinks/domain/ids';
import { completeContractTerms, resolveContractPlaceholders } from '@clinks/domain/contracts';
import { contractDto, contractDetail, issueContract } from '@clinks/contracts/contracts';
import type { ContractRepos, IssueRequest } from '../../data/contracts/repositories.ts';
import { type MockRecord, ContractDemoStore, audit, token } from './store.ts';
import { activate, effectiveStatus, openRecord, practiceDemo, mockPdf } from './signing.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
function availableLinks(r: MockRecord) {
	if (!openRecord(r) || effectiveStatus(r) === 'expired') return [];
	return r.links.filter((l) => r.signers.some((s) => s.roleKey === l.roleKey && s.status === 'pending'));
}
export function demoRecords(store: ContractDemoStore): ContractRepos['contractsRepo'] {
	function newRecord(input: IssueRequest) {
		const parsed = issueContract.parse(input),
			s = store.read(),
			t = store.template(s, input.templateId, 'write'),
			v = t.version;
		const { tenantId, userId } = store.caller();
		const party = store.db.table('parties').find((p) => p.tenantId === tenantId && p.id === input.partyId),
			practice = store.db.table('tenants').find((p) => p.id === tenantId);
		if (!party || !practice || !v || t.archived) throw store.error();
		const id = store.receipt(s, 'issue', input.requestId, JSON.stringify(parsed), () => {
			const now = new Date();
			const document = input.documentJsonOverride ?? v.documentJson;
			if (!completeContractTerms(document, parsed.terms)) throw store.error('validation');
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
				documentJson: document
					? resolveContractPlaceholders(document, {
							...demoPlaceholderContext(store, practice, party.id, t.scope, now),
							...parsed.terms,
						})
					: null,
				order: t.signingOrder,
				roles: v.signerRoles,
				allowDecline: t.allowRecipientDecline,
				requireOtp: t.requireOtp,
				declineReason: null,
				links: [],
				signers: [],
				auditEvents: [],
			};
			for (const role of v.signerRoles) {
				const source = input.signers.find((x) => x.roleKey === role.key);
				if (!source) {
					if (role.required) throw store.error('validation');
					continue;
				}
				if (role.kind === 'external' && (input.delivery === 'email' || t.requireOtp) && !source.signerEmail)
					throw store.error('validation');
				record.signers.push({
					id: newId(),
					roleKey: role.key,
					roleLabel: role.label,
					kind: role.kind,
					required: role.required,
					signingOrder: role.order,
					signerName: source.signerName,
					signerEmail: source.signerEmail ?? null,
					userId: source.userId,
					partyId: source.partyId,
					status: 'waiting',
					place: null,
					signedAt: null,
					token: token(),
					values: {},
				});
			}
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
	return {
		list: async (f) => {
			const { tenantId } = store.caller();
			return store
				.read()
				.contracts.filter(
					(r) =>
						r.tenantId === tenantId &&
						(f.mine ? store.ownsHrRecord(r) : store.can(r.scope, 'read') || store.ownsHrRecord(r)) &&
						(!f.scope || f.scope === r.scope) &&
						(!f.partyId || f.partyId === r.partyId) &&
						(!f.status || effectiveStatus(r) === f.status) &&
						(!f.q || r.title.toLocaleLowerCase().includes(f.q.toLocaleLowerCase())),
				)
				.reverse()
				.map((r) => contractDto.parse({ ...r, status: effectiveStatus(r) }));
		},
		get: async (id) => {
			const r = store.record(store.read(), id, 'read');
			return contractDetail.parse({
				...r,
				links: store.can(r.scope, 'write') ? availableLinks(r) : [],
				status: effectiveStatus(r),
			});
		},
		issue: async (input) => newRecord(input),
		revoke: async (id) => {
			const s = store.read(),
				r = store.record(s, id, 'write');
			if (r.status === 'revoked') return;
			if (!openRecord(r) || effectiveStatus(r) === 'expired') throw store.error('conflict');
			r.status = 'revoked';
			r.links = [];
			for (const i of r.signers) if (i.status !== 'signed') i.status = 'revoked';
			audit(r, 'revoked');
			store.write(s);
		},
		remind: async (id) => {
			const s = store.read(),
				r = store.record(s, id, 'write');
			if (!openRecord(r) || effectiveStatus(r) === 'expired') throw store.error('conflict');
			const pending = r.signers.filter((s) => s.kind === 'external' && s.status === 'pending' && s.signerEmail);
			if (!pending.length) throw store.error('validation');
			const now = Date.now(),
				due = pending.filter((s) => !s.remindedAt || now - s.remindedAt >= 12 * 3600_000);
			if (!due.length) throw store.error('conflict');
			for (const signer of due) {
				signer.remindedAt = now;
				audit(r, 'reminded', signer.id);
			}
			store.write(s);
		},
		practiceSign: async (id, input) => {
			const s = store.read(),
				r = store.record(s, id, 'write');
			practiceDemo(store, r, input);
			store.write(s);
		},
		pdf: async (id) => {
			const record = store.record(store.read(), id, 'read');
			if (record.status !== 'signed') throw store.error();
			return mockPdf(store, record);
		},
	};
}
