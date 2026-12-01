import type {
	ContractTemplate,
	ContractPreview,
	PatientContract,
	SignatureInput,
	IssuedContract,
} from '@clinks/contracts/physio-contracts';
import { MockApiError } from './database.ts';
import type { ApiClient } from './api-client.ts';
import type { FileStore } from '../platform/types.ts';
import type { MockPhysioContracts } from './mock-physio-contracts.ts';

export type ContractText = Pick<ContractTemplate, 'title' | 'body'>;
export type PatientSignature = Omit<SignatureInput, 'token'>;

export function receiptUncertain(error: unknown) {
	return !(error instanceof MockApiError) || error.code === 'offline' || error.code === 'internal';
}

/** Physio agreements are online-only and never enter the staff device's synced database. */
export class PhysioContracts {
	constructor(
		private readonly backend: ApiClient | MockPhysioContracts,
		private readonly files: FileStore,
	) {}

	list(patientId: string): Promise<PatientContract[]> {
		return 'request' in this.backend
			? this.backend.request('GET', '/physio/patients/' + encodeURIComponent(patientId) + '/contracts')
			: this.backend.list(patientId);
	}

	templates(): Promise<ContractTemplate[]> {
		return 'request' in this.backend
			? this.backend.request('GET', '/physio/contract-templates')
			: this.backend.templates();
	}

	saveTemplate(text: ContractText, requestId: string, previous?: ContractTemplate): Promise<ContractTemplate> {
		const path = '/physio/contract-templates' + (previous ? '/' + encodeURIComponent(previous.id) : '');
		return 'request' in this.backend
			? this.backend.request('POST', path, previous ? { ...text, revision: previous.revision } : { ...text, requestId })
			: this.backend.saveTemplate(text, requestId, previous);
	}

	removeTemplate(id: string): Promise<void> {
		return 'request' in this.backend
			? this.backend.request('DELETE', '/physio/contract-templates/' + encodeURIComponent(id))
			: this.backend.removeTemplate(id);
	}

	issue(patientId: string, text: ContractText, requestId: string): Promise<IssuedContract> {
		return 'request' in this.backend
			? this.backend.request('POST', '/physio/patients/' + encodeURIComponent(patientId) + '/contracts', {
					...text,
					requestId,
				})
			: this.backend.issue(patientId, text, requestId);
	}

	revoke(id: string): Promise<void> {
		return 'request' in this.backend
			? this.backend.request('DELETE', '/physio/contracts/' + encodeURIComponent(id) + '/signing')
			: this.backend.revoke(id);
	}

	pdf(contract: PatientContract): Promise<Blob> {
		return 'request' in this.backend
			? this.backend.download('/physio/contracts/' + encodeURIComponent(contract.id) + '/pdf')
			: this.backend.download(contract.id);
	}

	async download(contract: PatientContract) {
		this.files.save(await this.pdf(contract), contract.id + '.pdf');
	}

	details(token: string): Promise<ContractPreview> {
		return 'request' in this.backend
			? this.backend.publicPost('/public/physio-contracts/preview', { token })
			: this.backend.details(token);
	}

	sign(token: string, signature: PatientSignature): Promise<{ signedAt: string }> {
		return 'request' in this.backend
			? this.backend.publicPost('/public/physio-contracts/sign', { ...signature, token })
			: this.backend.sign({ ...signature, token });
	}
}
