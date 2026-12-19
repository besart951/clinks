import type { MinuteBalance } from '@clinks/domain/care-budget';
import type { Workspace } from '../../workspace.svelte.ts';

/** The same text in the list and the expanded KLV breakdown. */
export function balanceLabel(workspace: Pick<Workspace, 't'>, value: MinuteBalance) {
	const { ordered, recorded, remaining } = value;
	if (remaining === null) return workspace.t('ui.ws.care.no_order_short');
	if (!ordered)
		return recorded
			? workspace.t('ui.ws.care.balance_unordered', { count: recorded })
			: workspace.t('ui.ws.care.balance_no_target');
	return workspace.t(remaining < 0 ? 'ui.ws.care.balance_excess' : 'ui.ws.care.balance_left', {
		count: Math.abs(remaining),
	});
}
