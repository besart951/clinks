import type { ContractFieldValues } from '@clinks/domain/contracts';
import type { ContractDetail, ContractRepos } from '../../data/contracts/repositories.ts';
import { InlineAction, type ActionContext } from '../../state/inline-action.svelte.ts';
import { canAccessContracts } from './access.ts';

type RecordSource = ActionContext & {
	readonly session: Parameters<typeof canAccessContracts>[0];
	readonly contractsRepo: Pick<ContractRepos['contractsRepo'], 'practiceSign' | 'remind' | 'revoke'>;
	readonly userSignatureRepo: Pick<ContractRepos['userSignatureRepo'], 'get'>;
};
type Agreement = Pick<ContractDetail, 'id' | 'status' | 'scope'> & {
	signers: readonly Pick<ContractDetail['signers'][number], 'roleKey' | 'kind' | 'status' | 'signerEmail'>[];
};

export class ContractRecordActions {
	readonly action: InlineAction;
	counter = $state('');
	place = $state('');
	saved = $state(false);
	hasSaved = $state(false);
	values = $state<ContractFieldValues>({});

	constructor(
		private readonly source: RecordSource,
		private readonly current: () => Agreement,
		private readonly reload: () => void,
	) {
		this.action = new InlineAction(source);
	}

	get writable() {
		const record = this.current();
		return (
			this.action.active &&
			canAccessContracts(this.source.session, record.scope, 'write') &&
			(record.status === 'pending' || record.status === 'partially_signed')
		);
	}

	get canRemind() {
		return (
			this.writable &&
			this.current().signers.some((s) => s.kind === 'external' && s.status === 'pending' && s.signerEmail)
		);
	}

	async checkSignature() {
		if (!this.writable) return;
		try {
			const signature = await this.source.userSignatureRepo.get();
			if (this.writable) this.hasSaved = !!signature;
		} catch {
			// A saved signature is optional. Manual signing remains available.
		}
	}

	#canSign(role: string) {
		return (
			this.writable &&
			this.current().signers.some((s) => s.kind === 'practice' && s.status === 'pending' && s.roleKey === role)
		);
	}

	select(role: string) {
		if (this.action.busy || !this.#canSign(role) || this.counter === role) return;
		this.counter = role;
		this.values = {};
		this.saved = false;
		this.action.error = '';
	}

	sign() {
		if (!this.#canSign(this.counter)) return;
		return this.action.run(
			() =>
				this.source.contractsRepo.practiceSign(this.current().id, {
					roleKey: this.counter,
					place: this.place,
					values: $state.snapshot(this.values),
					useSavedSignature: this.saved && this.hasSaved,
				}),
			() => {
				this.counter = '';
				this.values = {};
				this.saved = false;
				this.reload();
			},
		);
	}

	remind() {
		if (this.canRemind) return this.action.run(() => this.source.contractsRepo.remind(this.current().id), this.reload);
	}

	revoke() {
		if (this.writable) return this.action.run(() => this.source.contractsRepo.revoke(this.current().id), this.reload);
	}
}
