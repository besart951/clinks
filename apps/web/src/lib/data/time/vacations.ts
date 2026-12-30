import type { VacationCommand, VacationResult } from '@clinks/contracts/vacations';
import type { ApiRequests } from '../http.ts';
export type VacationDecision = (command: VacationCommand) => Promise<VacationResult>;
export function remoteVacations(client: ApiRequests): VacationDecision {
	return (command) => client.request('POST', '/time/vacations', command);
}
