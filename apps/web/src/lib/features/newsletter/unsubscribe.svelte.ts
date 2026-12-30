import type { UnsubscribeView } from '@clinks/contracts/newsletter';
import { ApiError } from '../../data/api-error.ts';
import type { Workspace } from '../../workspace-context.ts';

type UnsubscribeContext = Pick<Workspace, 'message'> & {
	readonly newsletterConsents: Pick<Workspace['newsletterConsents'], 'reason' | 'unsubscribe' | 'unsubscribeView'>;
};
/** The page behind a newsletter's unsubscribe link: one click, then an optional reason. */
export class UnsubscribeModel {
	view = $state.raw<UnsubscribeView | null>(null);
	fatal = $state('');
	busy = $state(false);
	reason = $state('');
	thanked = $state(false);
	inactive = $state(false);
	error = $state('');
	readonly #workspace: UnsubscribeContext;
	readonly #token: string;

	constructor(workspace: UnsubscribeContext, token: string) {
		this.#workspace = workspace;
		this.#token = token;
	}

	async load() {
		try {
			this.view = await this.#workspace.newsletterConsents.unsubscribeView(this.#token);
		} catch (error) {
			this.inactive = error instanceof ApiError && error.code === 'not_found';
			this.fatal = this.#workspace.message(error);
		}
	}

	unsubscribe() {
		return this.#busy(async () => {
			await this.#workspace.newsletterConsents.unsubscribe(this.#token);
			this.view = this.view && { ...this.view, done: true };
		});
	}

	sendReason() {
		return this.#busy(async () => {
			await this.#workspace.newsletterConsents.reason(this.#token, this.reason.trim());
			this.thanked = true;
		});
	}

	async #busy(work: () => Promise<void>) {
		if (this.busy) return;
		this.error = '';
		this.busy = true;
		try {
			await work();
		} catch (error) {
			if (error instanceof ApiError && error.code === 'not_found') {
				this.inactive = true;
				this.fatal = this.#workspace.message(error);
			} else this.error = this.#workspace.message(error);
		} finally {
			this.busy = false;
		}
	}
}
