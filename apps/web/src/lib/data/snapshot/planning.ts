import type { ShiftWindow } from '@clinks/domain/spitex-capacity';
import type { ReserveCandidate } from '@clinks/domain/spitex-reserve';
import type { TenantId } from '@clinks/domain/ids';
export interface MockWorkWindows {
	id: string;
	tenantId: TenantId;
	userId: string;
	weekStart: string;
	revision: number;
	windows: ShiftWindow[];
}
export interface MockVisitReserves {
	id: string;
	tenantId: TenantId;
	sourceLabel: string | null;
	candidates: ReserveCandidate[];
}
