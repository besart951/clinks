import { contractDetail, contractDto } from '@clinks/contracts/contracts';
import type { ContractRepos } from '../../data/contracts/repositories.ts';
import { mockPdf } from './record-pdf.ts';
import { effectiveStatus, openRecord, practiceDemo } from './signing.ts';
import { ContractDemoStore, audit } from './store.ts';
import { availableLinks, issueDemoContract } from './issue.ts';
export function demoRecords(store: ContractDemoStore): ContractRepos['contractsRepo'] {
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
		issue: async (input) => issueDemoContract(store, input),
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
