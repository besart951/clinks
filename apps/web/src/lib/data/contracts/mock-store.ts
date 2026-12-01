import type { ContractDetail, ContractRepos, Signature, TemplateDetail, Version } from './repositories.ts';
import type { ContractFieldValues, ContractScope, ContractSignerRole, SigningOrder } from '@clinks/domain/contracts';
import { contractScopeAccess } from '@clinks/domain/contracts';
import type { StorageLike, WorkspaceCache } from '../database.ts';
import { mockError, type RequestContext } from '../repository.ts';
import type { Platform } from '../../platform/types.ts';
import { browserFileCache } from '../../platform/web.svelte.ts';
import type { MockPhysioContracts } from '../mock-physio-contracts.ts';
import { legacyContracts } from './mock-legacy.ts';
import { newId } from '@clinks/domain/ids';

export type MockTemplate = TemplateDetail & { tenantId: string; versions: Version[]; seed?: string };
export type MockSigner = ContractDetail['signers'][number] & {
	token: string;
	values: ContractFieldValues;
	userId?: string;
	partyId?: string;
	receipt?: string;
	verified?: boolean;
	requested?: number;
	attempts?: number;
};
export type MockRecord = Omit<ContractDetail, 'signers'> & {
	tenantId: string;
	creator: string | null;
	legacy?: true;
	practice: string;
	logo?: string | null;
	signers: MockSigner[];
	order: SigningOrder;
	allowDecline: boolean;
	roles: ContractSignerRole[];
	lastReminder?: number;
};
type Receipt = { tenantId: string; userId: string; requestId: string; operation: string; payload: string; id: string };
type Store = {
	templates: MockTemplate[];
	contracts: MockRecord[];
	signatures: Record<string, Signature>;
	receipts: Receipt[];
};
const storageKey = 'clinks.demo.contracts.v1';
const empty = (): Store => ({ templates: [], contracts: [], signatures: {}, receipts: [] });
// Instantiated only by the synthetic demo. Real contracts are online-only and never enter browser storage.
export class ContractDemoStore {
	readonly files = browserFileCache('clinks-synthetic-contract-files');
	private memory = empty();
	constructor(
		readonly db: WorkspaceCache,
		readonly context: RequestContext,
		readonly storage: StorageLike | null,
		readonly platform: Platform,
		readonly legacy?: MockPhysioContracts,
	) {}
	read(): Store {
		const raw = this.storage?.getItem(storageKey);
		const s: Store = raw ? JSON.parse(raw) : structuredClone(this.memory);
		const tenant = this.context.tenantId();
		if (!tenant || !this.legacy || !this.can('physio', 'read')) return s;
		const locale = this.db.table('tenants').find((t) => t.id === tenant)?.locale ?? 'de-CH';
		const old = legacyContracts(this.legacy, tenant, locale === 'en-US' ? 'en-US' : 'de-CH', this.context.localize);
		const existing = new Set(s.templates.map((t) => t.id));
		s.templates.push(...old.templates.filter((t) => !existing.has(t.id)));
		s.contracts.unshift(...old.contracts);
		return s;
	}
	write(s: Store) {
		// v1 links can still sign or revoke their records. Always read their current status and original signed bytes.
		const data = { ...s, contracts: s.contracts.filter((r) => !r.legacy) };
		if (this.storage) this.storage.setItem(storageKey, JSON.stringify(data));
		else this.memory = structuredClone(data);
	}
	error(kind: 'not_found' | 'conflict' | 'validation' | 'forbidden' = 'not_found', key?: string) {
		return mockError(
			this.context,
			kind,
			key ??
				{
					not_found: 'error.ws.not_found',
					conflict: 'error.conflict',
					validation: 'error.validation',
					forbidden: 'error.forbidden',
				}[kind],
		);
	}
	caller() {
		const tenantId = this.context.tenantId(),
			userId = this.context.actorId();
		if (!tenantId || !userId) throw this.error('forbidden');
		return { tenantId, userId };
	}
	can(scope: ContractScope, mode: 'read' | 'write') {
		const a = contractScopeAccess[scope];
		return (!a.module || this.context.booked(a.module)) && this.context.can(a[mode]);
	}
	check(scope: ContractScope, mode: 'read' | 'write') {
		if (!this.can(scope, mode)) throw this.error('forbidden');
	}
	template(s: Store, id: string, mode: 'read' | 'write') {
		const { tenantId } = this.caller();
		const r = s.templates.find((v) => v.tenantId === tenantId && v.id === id);
		if (!r) throw this.error();
		this.check(r.scope, mode);
		return r;
	}
	ownsHrRecord(record: MockRecord) {
		const { tenantId, userId } = this.caller();
		return (
			record.tenantId === tenantId &&
			record.scope === 'hr' &&
			this.db
				.table('employeeFacets')
				.some((e) => e.tenantId === tenantId && e.partyId === record.partyId && e.userId === userId)
		);
	}
	record(s: Store, id: string, mode: 'read' | 'write') {
		const { tenantId } = this.caller();
		const r = s.contracts.find((v) => v.tenantId === tenantId && v.id === id);
		if (!r) throw this.error();
		if (mode !== 'read' || !this.ownsHrRecord(r)) this.check(r.scope, mode);
		return r;
	}
	receipt(s: Store, operation: string, requestId: string, payload: string, create: () => string) {
		const { tenantId, userId } = this.caller();
		const prior = s.receipts.find(
			(r) => r.tenantId === tenantId && r.userId === userId && r.operation === operation && r.requestId === requestId,
		);
		if (prior) {
			if (prior.payload !== payload) throw this.error('conflict');
			return prior.id;
		}
		const id = create();
		s.receipts.push({ tenantId, userId, operation, requestId, payload, id });
		return id;
	}

	scopesForParty(tenantId: string, id: string): ContractScope[] {
		return [
			...new Set(
				this.read()
					.contracts.filter(
						(r) => r.tenantId === tenantId && (r.partyId === id || r.signers.some((s) => s.partyId === id)),
					)
					.map((r) => r.scope),
			),
		];
	}
	mergePatient(tenantId: string, id: string, source: string) {
		const s = this.read();
		let changed = false;
		for (const r of s.contracts) {
			if (r.tenantId !== tenantId) continue;
			for (const target of [r, ...r.signers])
				if (target.partyId === source) {
					target.partyId = id;
					changed = true;
				}
		}
		if (changed) this.write(s);
	}
}
export function audit(
	row: MockRecord,
	eventType: ContractDetail['auditEvents'][number]['eventType'],
	signerId: string | null = null,
) {
	row.auditEvents.push({ id: newId(), createdAt: new Date().toISOString(), eventType, signerId });
}
export function token() {
	return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replaceAll('=', '');
}
export function signatureRepo(store: ContractDemoStore): ContractRepos['userSignatureRepo'] {
	const key = () => {
		const { tenantId, userId } = store.caller();
		return tenantId + ':' + userId;
	};
	return {
		get: async () => store.read().signatures[key()] ?? null,
		set: async (signature) => {
			const s = store.read();
			s.signatures[key()] = signature;
			store.write(s);
		},
		remove: async () => {
			const s = store.read();
			delete s.signatures[key()];
			store.write(s);
		},
	};
}
