import type { ContractFieldValues, ContractScope, ContractSignerRole, SigningOrder } from '@clinks/domain/contracts';
import { contractScopeAccess } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import type {
	ContractDetail,
	ContractRepos,
	Signature,
	TemplateDetail,
	Version,
} from '../../data/contracts/repositories.ts';
import type { StorageLike, TableReader } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { currentCaller, sameCaller } from '../../data/session-scope.ts';
import type { OfflineFiles } from '../../platform/types.ts';
import { mockError } from '../repository.ts';
import { reserveRequest, type Operation, type Receipt } from './receipts.ts';

export type MockTemplate = TemplateDetail & { tenantId: string; versions: Version[]; seed?: string };
export type MockSigner = ContractDetail['signers'][number] & {
	token: string;
	values: ContractFieldValues;
	userId?: string;
	partyId?: string;
	receipt?: string;
	verified?: boolean;
	remindedAt?: number;
	requested?: number;
	attempts?: number;
};
export type MockRecord = Omit<ContractDetail, 'signers'> & {
	tenantId: string;
	creator: string | null;
	practice: string;
	logo?: string | null;
	signers: MockSigner[];
	order: SigningOrder;
	allowDecline: boolean;
	roles: ContractSignerRole[];
};
type Store = {
	templates: MockTemplate[];
	contracts: MockRecord[];
	signatures: Record<string, Signature>;
	receipts: Receipt[];
};
const storageKey = 'clinks.demo.contracts.v1';
const empty = (): Store => ({ templates: [], contracts: [], signatures: {}, receipts: [] });
export type ContractFiles = Pick<OfflineFiles, 'get' | 'put' | 'remove'>;
export type ContractStorage = { storage: StorageLike | null; files: ContractFiles };
// Instantiated only by the synthetic demo. Real contracts are online-only and never enter browser storage.
export class ContractDemoStore {
	readonly files: ContractFiles;
	private readonly storage: StorageLike | null;
	private memory = empty();
	constructor(
		readonly db: TableReader,
		readonly context: RequestContext,
		resources: ContractStorage,
	) {
		this.files = resources.files;
		this.storage = resources.storage;
	}
	read(): Store {
		const raw = this.storage?.getItem(storageKey);
		return raw ? JSON.parse(raw) : structuredClone(this.memory);
	}
	write(s: Store) {
		if (this.storage) this.storage.setItem(storageKey, JSON.stringify(s));
		else this.memory = structuredClone(s);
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
		const { tenantId, actorId: userId, scopeVersion } = currentCaller(this.context);
		if (!tenantId || !userId) throw this.error('forbidden');
		return { tenantId, userId, scopeVersion };
	}
	requireCaller(previous: ReturnType<ContractDemoStore['caller']>) {
		const { tenantId, userId, scopeVersion } = previous;
		if (!sameCaller(this.context, { tenantId, actorId: userId, scopeVersion })) throw this.error('forbidden');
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
	receipt(s: Store, operation: Operation, requestId: string, input: unknown, create: () => string) {
		const id = reserveRequest(s.receipts, this.caller(), operation, requestId, input, create);
		if (!id) throw this.error('conflict');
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
