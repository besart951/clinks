import { ApiError } from '../../data/api-error';
import type { ContractFilters } from '../../data/contracts/repositories';
import type { ContractDto } from '@clinks/contracts/contracts';
import { Resource } from '../../state/resource.svelte';
import type { Workspace } from '../../workspace-context.ts';

type ListContext = Pick<Workspace, 'changes'> & {
	readonly contractsRepo: Pick<Workspace['contractsRepo'], 'list'>;
	readonly session: Pick<Workspace['session'], 'tenantId'>;
	readonly sync: Pick<NonNullable<Workspace['sync']>, 'pendingCount' | 'uploaded'> | null;
};

export class ContractListModel {
	readonly list: Resource<ContractDto[]>;
	retryOnUpload = $state(false);
	#disconnected = false;
	constructor(
		private readonly workspace: ListContext,
		private readonly filters: ContractFilters,
	) {
		this.list = new Resource(workspace.changes, [], () => this.#loadList());
	}

	async #loadList() {
		const { sync, contractsRepo, session } = this.workspace;
		const tenantId = session.tenantId;
		// Snapshot before the read: the upload can finish before its racing 404 arrives.
		const pending = this.filters.partyId && (await sync?.pendingCount());
		try {
			return await contractsRepo.list(this.filters);
		} catch (error) {
			if (!sync || !pending || !(error instanceof ApiError) || error.code !== 'not_found') throw error;
			try {
				await sync.uploaded();
			} catch (uploadError) {
				this.retryOnUpload = true;
				throw uploadError;
			}
			if (this.#disconnected || session.tenantId !== tenantId) throw error;
			return contractsRepo.list(this.filters);
		}
	}

	connect() {
		this.#disconnected = false;
		const disconnect = this.list.connect();
		const refresh = () => {
			if (document.visibilityState === 'visible') void this.list.reload(true);
		};
		window.addEventListener('focus', refresh);
		const timer = window.setInterval(() => {
			if (this.list.data?.some((row) => row.status === 'pending' || row.status === 'partially_signed')) refresh();
		}, 30_000);
		return () => {
			this.#disconnected = true;
			disconnect();
			window.removeEventListener('focus', refresh);
			clearInterval(timer);
		};
	}
}
