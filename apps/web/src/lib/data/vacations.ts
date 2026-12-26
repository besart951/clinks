import type { VacationCommand, VacationResult } from '@clinks/contracts/vacations';
import type { ApiClient } from './api-client.ts';
export type VacationDecision = (command: VacationCommand) => Promise<VacationResult>;
export function remoteVacations(client: ApiClient): VacationDecision {
	return (command) => client.request('POST', '/time/vacations', command);
}
