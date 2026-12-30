import type { VisitRuleChange } from '@clinks/contracts/visit-rules';
import type { Workspace } from '../../workspace-context.ts';
import { visitCount } from './load.ts';

/** Saves a rule of a series and says how many visits follow it and how many need a look. True when it was saved. */
export async function saveRule(
	workspace: Pick<Workspace, 'run' | 't' | 'capacity' | 'notify'>,
	needId: string,
	change: VisitRuleChange,
) {
	const result = await workspace.run(() => workspace.capacity.saveRule(needId, change));
	if (!result) return false;
	if (result.conflicts)
		workspace.notify.warning(
			workspace.t('ui.ws.weekplan.conflicts', { visits: visitCount(workspace, result.conflicts) }),
		);
	else workspace.notify.success(workspace.t('ui.ws.weekplan.saved', { visits: visitCount(workspace, result.changed) }));
	return true;
}
