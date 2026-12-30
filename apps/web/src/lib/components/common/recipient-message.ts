import { ApiError } from '../../data/api-error.ts';
import type { Workspace } from '../../workspace-context.ts';

type RecipientMessageContext = Pick<Workspace, 'message' | 't'>;

/** Resolve known recipient messages when rendering. Changing language must never retry a download or a postcode. */
export function recipientMessage(workspace: RecipientMessageContext, failure: unknown): () => string {
	if (failure instanceof ApiError) {
		if (failure.code === 'offline') return () => workspace.t('error.ws.offline_read');
		const key = failure.serverCode;
		switch (key) {
			case 'error.ws.share_invalid':
			case 'error.ws.invoice_link_invalid':
			case 'error.ws.invoice_link_locked':
			case 'error.ws.invoice_link_postcode':
				return () => workspace.t(key);
		}
	}
	const fallback = workspace.message(failure);
	return () => fallback;
}
