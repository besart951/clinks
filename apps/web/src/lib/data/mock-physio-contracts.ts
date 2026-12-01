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
}
interface DemoStore {
	templates: (ContractTemplate & { tenantId: string })[];
	contracts: MockAgreement[];
}

async function hash(value: string) {
	return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');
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

	private tenant(permission: 'physio.read' | 'physio.write') {
		if (!this.context.booked('physio')) throw mockError(this.context, 'forbidden', 'error.forbidden');
		return allowedCaller(this.context, permission).tenantId;
	}

	private missing() {
		return mockError(this.context, 'not_found', 'error.ws.not_found');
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
			const tenantId = this.tenant('physio.read');
			return this.read()
				.templates.filter((t) => t.tenantId === tenantId)
				.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
				.map(({ id, title, body, revision }) => ({ id, title, body, revision }));
		});
	}

	saveTemplate(text: ContractContent, previous?: ContractTemplate) {
		return this.db.request(() => {
			const tenantId = this.tenant('physio.write');
			const data = this.read();
			const content = contractContent.parse(text);
			const old = previous && data.templates.find((t) => t.tenantId === tenantId && t.id === previous.id);
			if (previous && !old) throw this.missing();
			if (old && old.revision !== previous?.revision) throw mockError(this.context, 'conflict', 'error.conflict');
			const template = { ...content, id: old?.id ?? newId(), revision: (old?.revision ?? 0) + 1 };
			if (old) Object.assign(old, template);
			else data.templates.push({ ...template, tenantId });
			this.write(data);
			return template;
		});
	}

	removeTemplate(id: string) {
		return this.db.request(() => {
			const tenantId = this.tenant('physio.write');
			const data = this.read();
			const index = data.templates.findIndex((t) => t.tenantId === tenantId && t.id === id);
			if (index < 0) throw this.missing();
			data.templates.splice(index, 1);
			this.write(data);
		});
	}

	list(id: string) {
		return this.db.request(() => {
			const tenantId = this.tenant('physio.read');
			this.patient(tenantId, id);
			return this.read()
				.contracts.filter((r) => r.patientId === id && r.tenantId === tenantId)
				.map((r) => ({ ...r.summary, status: statusOf(r.summary) }))
				.reverse();
		});
	}

	async issue(patientId: string, text: ContractContent) {
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		const token = btoa(String.fromCharCode(...bytes))
			.replaceAll('+', '-')
			.replaceAll('/', '_')
			.replace(/=+$/u, '');
		const tokenHash = await hash(token);
		return this.db.request(() => {
			const tenantId = this.tenant('physio.write');
			const patient = this.patient(tenantId, patientId);
			const practice = this.db.table('tenants').find((t) => t.id === tenantId);
			if (!practice) throw this.missing();
			const { title, body } = contractContent.parse(text);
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
			const data = this.read();
			data.contracts.push({ summary: contract, tenantId, patientId, body, tokenHash });
			this.write(data);
			return { contract, token };
		});
	}

	revoke(id: string) {
		return this.db.request(() => {
			const tenantId = this.tenant('physio.write');
			const data = this.read();
			const row = data.contracts.find((row) => row.tenantId === tenantId && row.summary.id === id);
			if (!row || statusOf(row.summary) !== 'pending') throw this.missing();
			row.summary.status = 'revoked';
			this.write(data);
		});
	}

	private pending(data: DemoStore, tokenHash: string) {
		const row = data.contracts.find((r) => r.tokenHash === tokenHash);
		if (
			!row ||
			statusOf(row.summary) !== 'pending' ||
			!this.db
				.table('tenants')
				.some((tenant) => tenant.id === row.tenantId && tenant.enabledModules.includes('physio')) ||
			!this.db
				.table('partyRoles')
				.some((role) => role.tenantId === row.tenantId && role.partyId === row.patientId && role.role === 'patient')
		) {
			const key = 'error.ws.contract_link_invalid';
			throw new MockApiError('not_found', this.context.localize(key), {}, key);
		}
		return row;
	}

	async details(token: string) {
		const tokenHash = await hash(token);
		return this.db.request(() => {
			const {
				body,
				summary: { id, title, patientName, practiceName, expiresAt },
			} = this.pending(this.read(), tokenHash);
			return { id, title, body, patientName, practiceName, expiresAt };
		});
	}

	async sign(input: SignatureInput) {
		const signature = signatureInput.parse(input);
		const preview = await this.details(signature.token);
		const signedAt = new Date().toISOString();
		const [{ renderPhysioContract }, { browserPdfAssets }] = await Promise.all([
			import('@clinks/invoice-pdf/physio-contract'),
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
		const tokenHash = await hash(signature.token);
		return this.db.request(() => {
			const data = this.read();
			const row = this.pending(data, tokenHash);
			row.pdf = pdf;
			row.summary.signedAt = signedAt;
			row.summary.status = 'signed';
			this.write(data);
			return { signedAt };
		});
	}

	async download(id: string) {
		const pdf = await this.db.request(() => {
			const tenantId = this.tenant('physio.read');
			const row = this.read().contracts.find((r) => r.tenantId === tenantId && r.summary.id === id);
			if (!row?.pdf) throw this.missing();
			return row.pdf;
		});
		return new Blob([new Uint8Array(await bytesOf(pdf))], { type: 'application/pdf' });
	}
}
