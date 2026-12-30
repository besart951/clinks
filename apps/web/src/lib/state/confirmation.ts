import type { WorkspaceActions } from './actions.ts';

export function confirmDiscard(workspace: Pick<WorkspaceActions, 't'>, onConfirm: () => void): ConfirmRequest {
	return {
		title: workspace.t('ui.ws.unsaved.title'),
		description: workspace.t('ui.ws.unsaved.text'),
		confirmLabel: workspace.t('ui.ws.unsaved.discard'),
		destructive: true,
		onConfirm,
	};
}

export interface ConfirmRequest {
	title: string;
	description: string;
	confirmLabel: string;
	destructive?: boolean;
	/** Offer an explicit discard alongside saving a draft and continuing to edit. */
	onDiscard?: () => void;
	onConfirm: () => void | Promise<void>;
}
