import type * as dto from '@clinks/contracts/contracts';
import type { z } from 'zod';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { readContract, requireWrite, workspace } from './common.ts';
import { issueContractFromTemplate } from './issue.ts';
import * as management from './management.ts';
import { practiceSign } from './practice-signature.ts';
import type { SignatureServices } from './sealing.ts';
type Dependencies = Pick<Services, 'db'> & SignatureServices;

export function workspaceContracts(services: Dependencies) {
	return {
		list(claims: AccessClaims, filters: management.ContractFilters) {
			return workspace(services, claims, (tx, member) => management.listContracts(tx, services.now(), member, filters));
		},
		issue(claims: AccessClaims, input: dto.IssueContract, caller: Caller) {
			return workspace(services, claims, (tx, scope) => issueContractFromTemplate(tx, services, scope, input, caller));
		},
		detail(claims: AccessClaims, id: string) {
			return workspace(services, claims, (tx, scope) => management.contractDetail(tx, services, id, scope));
		},
		pdf(claims: AccessClaims, id: string) {
			return workspace(services, claims, (tx, scope) => management.downloadPdf(tx, scope, services, id));
		},
		sign(claims: AccessClaims, id: string, input: z.infer<typeof dto.practiceSignature>, caller: Caller) {
			return workspace(services, claims, async (tx, scope) => {
				const row = await readContract(tx, id, true);
				await requireWrite(tx, scope, row.scope);
				return practiceSign(tx, services, row, scope, input, caller);
			});
		},
		remind(claims: AccessClaims, id: string) {
			return workspace(services, claims, (tx, scope) => management.remind(tx, scope, services, id));
		},
		revoke(claims: AccessClaims, id: string) {
			return workspace(services, claims, (tx, scope) => management.revoke(tx, scope, services, id));
		},
	};
}
