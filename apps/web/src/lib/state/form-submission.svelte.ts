import type { WorkspaceActions, Notifications } from './actions.ts';
import type { TranslationParams } from '../i18n/translator.svelte.ts';

type CurrentSubmission = (outcome: 'success' | 'error') => boolean;

export type FormFeedback = Pick<WorkspaceActions, 'fieldErrors' | 'message' | 't'> & {
	readonly notify: Notifications;
};

/** Each form owns its busy state and validation. A submission runs once per pending action. */
export class FormSubmission {
	busy = $state(false);
	fields = $state<Record<string, string>>({});

	constructor(private readonly feedback: FormFeedback) {}

	clear() {
		this.fields = {};
	}

	/** Use the result directly, including a successful void return. */
	attempt<T>(action: () => Promise<T>, success?: string, current?: CurrentSubmission): Promise<T | null> {
		return this.#submit(action, { success, inline: false, current });
	}

	/** Return the saved record to the sheet and display field errors next to their input. */
	record<T>(action: () => Promise<T | null>, current?: CurrentSubmission): Promise<T | null> {
		return this.#submit(action, { inline: true, current });
	}

	/** Forms that display their field errors inline only need to know whether to close. */
	async complete(action: () => Promise<unknown>, success: string, params?: TranslationParams): Promise<boolean> {
		const ok = await this.#submit(
			async () => {
				await action();
				return true;
			},
			{ success, params, inline: true },
		);
		return ok === true;
	}

	async #submit<T>(
		action: () => Promise<T>,
		options: { success?: string; params?: TranslationParams; inline: boolean; current?: CurrentSubmission },
	): Promise<T | null> {
		if (this.busy) return null;
		this.busy = true;
		this.clear();
		const { t, notify, message, fieldErrors } = this.feedback;
		try {
			const result = await action();
			if (options.current && !options.current('success')) return null;
			if (options.success) notify.success(t(options.success, options.params));
			return result;
		} catch (error) {
			if (options.current && !options.current('error')) return null;
			this.fields = fieldErrors(error);
			if (!options.inline || Object.keys(this.fields).length === 0) notify.error(message(error));
			return null;
		} finally {
			this.busy = false;
		}
	}
}
