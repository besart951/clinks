import { ApiError } from '../../data/api-error.ts';
import type { Workspace } from '../../workspace-context.ts';

export type AuthFeedback = Pick<Workspace, 'fieldErrors' | 'message' | 't'>;

// Re-render only known account errors when the language changes. Keep other server messages intact.
export function authMessage(workspace: AuthFeedback, failure: unknown): string {
	if (failure instanceof ApiError) {
		const key = failure.serverCode;
		switch (key) {
			case 'error.invalid_credentials':
			case 'error.invitation_expired':
			case 'error.invitation_invalid':
			case 'error.ws.invalid_code':
			case 'error.reset_link_invalid':
			case 'error.unauthorized':
			case 'error.rate_limited':
				return workspace.t(key);
		}
	}
	return workspace.message(failure);
}

/** The sending state each sign-in form owns: whether it is busy, the error and the errors per field. */
export class Submission {
	busy = $state(false);
	#workspace: AuthFeedback;
	#result = $state.raw<{ failure?: unknown }>({});
	serverCode = $derived(this.#result.failure instanceof ApiError ? this.#result.failure.serverCode : undefined);
	error = $derived.by(() => ('failure' in this.#result ? authMessage(this.#workspace, this.#result.failure) : ''));
	fields = $derived.by((): Record<string, string> => {
		const fields = 'failure' in this.#result ? this.#workspace.fieldErrors(this.#result.failure) : {};
		return this.serverCode === 'error.ws.invalid_code' && fields.code ? { ...fields, code: this.error } : fields;
	});

	constructor(workspace: AuthFeedback) {
		this.#workspace = workspace;
	}

	async run(action: () => Promise<void>): Promise<boolean> {
		this.busy = true;
		this.#result = {};
		try {
			await action();
			return true;
		} catch (error) {
			this.#result = { failure: error };
			return false;
		} finally {
			this.busy = false;
		}
	}
}
