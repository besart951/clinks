import type { ModuleKey, Permission } from '@clinks/domain/modules';
import { canEditVisits, canPlanTours } from '@clinks/domain/spitex-capacity';
interface PlanSession {
	can(permission: Permission): boolean;
	hasModule(module: ModuleKey): boolean;
}
export function canPlan(session: PlanSession) {
	return session.hasModule('spitex') && canPlanTours((p) => session.can(p));
}
export function canChangeVisit(session: PlanSession) {
	return session.hasModule('spitex') && canEditVisits((p) => session.can(p));
}
