import { consumptionStage, type MinuteBalance } from '@clinks/domain/care-budget';
import type { Workspace } from '../../workspace-context.ts';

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

/** Short text for the most urgent category in a collapsed row. */
export function usageLabel(workspace: Pick<Workspace, 't'>, value: MinuteBalance) {
	const stage = consumptionStage(value);
	if (stage === 80 || stage === 90) return workspace.t('ui.ws.care.balance_threshold_met', { level: stage });
	if (stage === 100) return workspace.t('ui.ws.care.balance_used');
	return balanceLabel(workspace, value);
}
