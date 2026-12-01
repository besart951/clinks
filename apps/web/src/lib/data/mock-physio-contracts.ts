import {
	contractContent,
	signatureInput,
	type ContractContent,
	type ContractTemplate,
	type PatientContract,
	type SignatureInput,
} from '@clinks/contracts/physio-contracts';
import { newId } from '@clinks/domain/ids';
import type { Locale } from '@clinks/i18n-types/catalog';
import { MockApiError, type StorageLike, type WorkspaceCache } from './database.ts';
import { allowedCaller, mockError, type RequestContext } from './repository.ts';
import type { FileStore } from '../platform/types.ts';
import { bytesOf } from './data-url.ts';

interface MockAgreement {
	summary: PatientContract;
	tenantId: string;
	patientId: string;
	body: string;
	tokenHash: string;
	pdf?: string;
	signatureHash?: string;
}
interface DemoStore {
	templates: (ContractTemplate & {
		tenantId: string;
		creation?: { requestId: string; actorId: string; contentHash: string };
		retired?: boolean;
	})[];
	contracts: MockAgreement[];
}

async function digest(value: string) {
	return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function hash(value: string) {
	return Array.from(await digest(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function statusOf(row: PatientContract): PatientContract['status'] {
	return row.status === 'pending' && Date.parse(row.expiresAt) <= Date.now() ? 'expired' : row.status;
}

/** Synthetic demo archive only; the production gateway never instantiates it. */
export class MockPhysioContracts {
	private memory: DemoStore = { templates: [], contracts: [] };
	private readonly key = 'clinks.demo.physio-contracts.v1';
	constructor(
		private readonly db: WorkspaceCache,
		private readonly context: RequestContext,
		private readonly storage: StorageLike | null,
		private readonly pdf: {
			files: FileStore;
			locale: () => Locale;
			t: (key: string, params?: Record<string, string | number>) => string;
		},
	) {}

	private read(): DemoStore {
		const raw = this.storage?.getItem(this.key);
		return raw ? (JSON.parse(raw) as DemoStore) : structuredClone(this.memory);
	}

	private write(data: DemoStore) {
		if (this.storage) this.storage.setItem(this.key, JSON.stringify(data));
		else this.memory = data;
	}

	scopesForParty(tenantId: string, patientId: string): 'physio'[] {
		return this.hasPatient(tenantId, patientId) ? ['physio'] : [];
	}
	// Expose historical metadata to the synthetic contract studio. Signed bytes and token hashes stay in the legacy store.
	snapshot(tenantId: string) {
		const data = this.read();
		return {
			templates: data.templates.filter((t) => t.tenantId === tenantId),
			contracts: data.contracts
				.filter((r) => r.tenantId === tenantId)
				.map(({ summary, patientId, body }) => ({ summary, patientId, body })),
		};
	}

	hasPatient(tenantId: string, patientId: string) {
		return this.read().contracts.some((row) => row.tenantId === tenantId && row.patientId === patientId);
	}

	mergePatient(tenantId: string, keepId: string, mergeId: string) {
		const data = this.read();
		const records = data.contracts.filter((row) => row.tenantId === tenantId && row.patientId === mergeId);
		if (!records.length) return;
		for (const row of records) row.patientId = keepId;
		this.write(data);
	}

	private caller(permission: 'physio.read' | 'physio.write') {
		if (!this.context.booked('physio')) throw mockError(this.context, 'forbidden', 'error.forbidden');
		return allowedCaller(this.context, permission);
	}

	private missing() {
		return mockError(this.context, 'not_found', 'error.ws.not_found');
	}

	private conflict() {
		return mockError(this.context, 'conflict', 'error.conflict');
	}

	private invalidLink() {
		const key = 'error.ws.contract_link_invalid';
		return new MockApiError('not_found', this.context.localize(key), {}, key);
	}

	private patient(tenantId: string, id: string) {
		const party = this.db.table('parties').find((row) => row.id === id && row.tenantId === tenantId);
		if (
			!party ||
			!this.db
				.table('partyRoles')
				.some((row) => row.tenantId === tenantId && row.partyId === id && row.role === 'patient')
		)
			throw this.missing();
		return party;
	}

	templates() {
		return this.db.request(() => {
			const { tenantId } = this.caller('physio.read');
			return this.read()
				.templates.filter((t) => t.tenantId === tenantId && !t.retired)
				.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
				.map(({ id, title, body, revision }) => ({ id, title, body, revision }));
		});
	}

	async saveTemplate(text: ContractContent, requestId: string, previous?: ContractTemplate) {
		const { title, body } = contractContent.parse(text);
		const contentHash = previous ? '' : await hash(JSON.stringify([title, body]));
		return this.db.request(() => {
			const { tenantId, actorId } = this.caller('physio.write');
			const data = this.read();
			if (previous) {
				const old = data.templates.find((t) => t.tenantId === tenantId && t.id === previous.id && !t.retired);
				if (!old) throw this.missing();
				if (old.revision === previous.revision + 1 && old.title === title && old.body === body) {
					return { id: old.id, title, body, revision: old.revision };
				}
				if (old.revision !== previous.revision) throw this.conflict();
				const next = { id: old.id, title, body, revision: old.revision + 1 };
				Object.assign(old, next);
				this.write(data);
				return next;
			}
			const old = data.templates.find(
				(t) => t.tenantId === tenantId && t.creation?.requestId === requestId && t.creation.actorId === actorId,
			);
			if (old) {
				if (old.retired || old.creation?.contentHash !== contentHash) throw this.conflict();
				return { id: old.id, title: old.title, body: old.body, revision: old.revision };
			}
			const template = { id: newId(), title, body, revision: 1 };
			data.templates.push({ ...template, tenantId, creation: { actorId, requestId, contentHash } });
			this.write(data);
			return template;
		});
	}

	removeTemplate(id: string) {
		return this.db.request(() => {
			const { tenantId } = this.caller('physio.write');
			const data = this.read();
			const template = data.templates.find((t) => t.tenantId === tenantId && t.id === id);
			if (!template || template.retired) return;
			template.retired = true;
			template.title = '';
			template.body = '';
			this.write(data);
		});
	}

	list(id: string) {
		return this.db.request(() => {
			const { tenantId } = this.caller('physio.read');
			this.patient(tenantId, id);
			return this.read()
				.contracts.filter((r) => r.patientId === id && r.tenantId === tenantId)
				.map((r) => ({ ...r.summary, status: statusOf(r.summary) }))
				.reverse();
		});
	}

	async issue(patientId: string, text: ContractContent, requestId: string) {
		const { tenantId, actorId } = this.caller('physio.write');
		// A random per-action UUID lets the demo re-derive the link without persisting the bearer token.
		const bytes = await digest(JSON.stringify(['demo-physio-issue', tenantId, actorId, requestId]));
		const token = btoa(String.fromCharCode(...bytes))
			.replaceAll('+', '-')
			.replaceAll('/', '_')
			.replace(/=+$/u, '');
		const tokenHash = await hash(token);
		return this.db.request(() => {
			const caller = this.caller('physio.write');
			if (caller.tenantId !== tenantId || caller.actorId !== actorId) throw this.missing();
			const patient = this.patient(tenantId, patientId);
			const practice = this.db.table('tenants').find((t) => t.id === tenantId);
			if (!practice) throw this.missing();
			const { title, body } = contractContent.parse(text);
			const data = this.read();
			const previous = data.contracts.find((row) => row.tokenHash === tokenHash);
			if (previous) {
				if (
					previous.patientId !== patientId ||
					previous.summary.title !== title ||
					previous.body !== body ||
					statusOf(previous.summary) !== 'pending'
				)
					throw this.conflict();
				return { contract: previous.summary, token };
			}
			const contract: PatientContract = {
				id: newId(),
				title,
				patientName: patient.displayName,
				practiceName: practice.name,
				issuedAt: new Date().toISOString(),
				expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
				signedAt: null,
				status: 'pending',
			};
			data.contracts.push({ summary: contract, tenantId, patientId, body, tokenHash });
			this.write(data);
			return { contract, token };
		});
	}

	revoke(id: string) {
		return this.db.request(() => {
			const { tenantId } = this.caller('physio.write');
			const data = this.read();
			const row = data.contracts.find((row) => row.tenantId === tenantId && row.summary.id === id);
			if (row?.summary.status === 'revoked') return;
			if (!row || row.summary.status === 'signed') throw this.missing();
			row.summary.status = 'revoked';
			this.write(data);
		});
	}

	private recipient(data: DemoStore, tokenHash: string) {
		const row = data.contracts.find((r) => r.tokenHash === tokenHash);
		if (
			!row ||
			(row.summary.status !== 'pending' && row.summary.status !== 'signed') ||
			Date.parse(row.summary.expiresAt) <= Date.now() ||
			!this.db
				.table('tenants')
				.some((tenant) => tenant.id === row.tenantId && tenant.enabledModules.includes('physio')) ||
			!this.db
				.table('partyRoles')
				.some((role) => role.tenantId === row.tenantId && role.partyId === row.patientId && role.role === 'patient')
		) {
			throw this.invalidLink();
		}
		return row;
	}

	private preview(row: MockAgreement) {
		const { id, title, patientName, practiceName, expiresAt } = row.summary;
		return { id, title, body: row.body, patientName, practiceName, expiresAt };
	}

	async details(token: string) {
		const tokenHash = await hash(token);
		return this.db.request(() => {
			const row = this.recipient(this.read(), tokenHash);
			if (row.summary.status !== 'pending') throw this.invalidLink();
			return this.preview(row);
		});
	}

	private receipt(row: MockAgreement, signatureHash: string) {
		if (row.summary.status === 'pending') return null;
		if (row.summary.signedAt && row.signatureHash === signatureHash) return { signedAt: row.summary.signedAt };
		throw this.invalidLink();
	}

	async sign(input: SignatureInput) {
		const signature = signatureInput.parse(input);
		const [tokenHash, signatureHash] = await Promise.all([hash(signature.token), hash(JSON.stringify(signature))]);
		const row = await this.db.request(() => this.recipient(this.read(), tokenHash));
		const receipt = this.receipt(row, signatureHash);
		if (receipt) return receipt;
		const preview = this.preview(row);
		const signedAt = new Date().toISOString();
		const [{ renderPhysioContract }, { browserPdfAssets }] = await Promise.all([
			import('@clinks/contract-pdf/legacy'),
			import('./invoice-pdf-assets.ts'),
		]);
		const bytes = await renderPhysioContract(
			{
				id: preview.id,
				title: preview.title,
				body: preview.body,
				patient: preview.patientName,
				practice: preview.practiceName,
				locale: this.pdf.locale(),
				t: this.pdf.t,
				signature: { signerName: signature.signerName, place: signature.place, signedAt, strokes: signature.strokes },
			},
			await browserPdfAssets(),
		);
		const pdf = await this.pdf.files.readAsDataUrl(
			new File([new Uint8Array(bytes)], 'contract.pdf', { type: 'application/pdf' }),
		);
		return this.db.request(() => {
			const data = this.read();
			const row = this.recipient(data, tokenHash);
			const completed = this.receipt(row, signatureHash);
			if (completed) return completed;
			row.signatureHash = signatureHash;
			row.pdf = pdf;
			row.summary.signedAt = signedAt;
			row.summary.status = 'signed';
			this.write(data);
			return { signedAt };
		});
	}

	async download(id: string) {
		const pdf = await this.db.request(() => {
			const { tenantId } = this.caller('physio.read');
			const row = this.read().contracts.find((r) => r.tenantId === tenantId && r.summary.id === id);
			if (!row?.pdf) throw this.missing();
			return row.pdf;
		});
		return new Blob([new Uint8Array(await bytesOf(pdf))], { type: 'application/pdf' });
	}
}

/** Issues only an active stored template for a verified synthetic demo booking. */
export async function issueVerifiedDemoAgreement(
	storage: StorageLike | null,
	input: import('./booking-demo-agreement.ts').BookingAgreementInput,
) {
	const key = 'clinks.demo.physio-contracts.v1';
	const read = () => JSON.parse(storage?.getItem(key) ?? '{"templates":[],"contracts":[]}') as DemoStore;
	const token = btoa(
		String.fromCharCode(...(await digest(JSON.stringify(['demo-booking-agreement', input.tenantId, input.requestId])))),
	)
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/u, '');
	const tokenHash = await hash(token),
		s = read();
	const template = s.templates.find((t) => !t.retired && t.id === input.templateId && t.tenantId === input.tenantId);
	if (!template || !storage) return null;
	if (!s.contracts.some((r) => r.tokenHash === tokenHash)) {
		s.contracts.push({
			summary: {
				id: newId(),
				title: template.title,
				patientName: input.patientName,
				practiceName: input.practiceName,
				issuedAt: new Date().toISOString(),
				expiresAt: new Date(Date.now() + 86400000).toISOString(),
				signedAt: null,
				status: 'pending',
			},
			tenantId: input.tenantId,
			patientId: input.patientId,
			body: template.body,
			tokenHash,
		});
		storage.setItem(key, JSON.stringify(s));
	}
	return token;
}
