import { inversePatch } from '../data/record-changes.ts';
import { ApiError } from '../data/api-error.ts';
import type { Patchable } from '@clinks/contracts/repository';
import { type TranslationParams } from '../i18n/translator.svelte.ts';

export interface RunOptions<T = unknown> {
	success?: string;
	successParams?: TranslationParams;
	undo?: (saved: T) => Promise<unknown>;
	/** A sheet can show the localized failure beside its controls instead of covering them with a toast. */
	onError?: (message: string) => void;
}

export interface Notifications {
	success(
		message: string,
		options?: { duration?: number; action?: { label: string; onClick: () => Promise<unknown> } },
	): void;
	error(message: string): void;
}

export interface Feedback extends Notifications {
	info(message: string): void;
	warning(message: string): void;
}
export function workspaceActions(
	t: (key: string, params?: TranslationParams) => string,
	notify: Notifications,
	scopeVersion: () => number = () => 0,
) {
	function requireScope(version: number) {
		if (scopeVersion() !== version) throw new ApiError('unauthorized', t('error.unauthorized'));
	}

	function message(error: unknown): string {
		return error instanceof ApiError ? error.message : t('error.internal');
	}

	function fieldErrors(error: unknown): { [field: string]: string } {
		return error instanceof ApiError ? error.fields : {};
	}

	function undoAction<T>(version: number, saved: T, undo: (saved: T) => Promise<unknown>) {
		async function restore() {
			requireScope(version);
			return undo(saved);
		}
		return { label: t('ui.ws.undo'), onClick: () => run(restore, { success: 'ui.ws.undone' }) };
	}

	/** Runs a change and reports the outcome as a toast, with an undo action where one is given. */
	async function run<T>(action: () => Promise<T>, options: RunOptions<T> = {}): Promise<T | null> {
		const version = scopeVersion();
		try {
			const result = await action();
			if (options.success && (!options.undo || version === scopeVersion())) {
				notify.success(t(options.success, options.successParams), {
					action: options.undo ? undoAction(version, result, options.undo) : undefined,
				});
			}
			return result;
		} catch (error) {
			if (options.onError) options.onError(message(error));
			else notify.error(message(error));
			return null;
		}
	}

	/**
	 * Saves an in-place edit of one record: a quiet toast with undo, which restores the previous values on the
	 * latest revision so later edits by others are not lost.
	 */
	async function patch<Record extends { id: string; revision: number }, Field extends keyof Record>(
		api: Patchable<Record, Partial<Pick<Record, Field>>>,
		record: Record,
		patch: Partial<Pick<Record, Field>>,
		label: string,
	): Promise<Record | null> {
		const version = scopeVersion();
		return run(() => api.update(record.id, record.revision, patch), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async (saved) => {
				const current = await api.get(record.id);
				requireScope(version);
				const previous = inversePatch(record, saved, current, patch);
				if (!previous) throw new ApiError('conflict', t('error.conflict'));
				if (Object.keys(previous).length === 0) return current;
				return api.update(record.id, current.revision, previous);
			},
		});
	}

	return { t, run, patch, message, fieldErrors };
}
export type WorkspaceActions = ReturnType<typeof workspaceActions>;
