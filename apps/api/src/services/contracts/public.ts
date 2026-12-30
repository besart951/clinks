import type { Submit } from '@clinks/contracts/contracts';
import { ApiError } from '../../errors.ts';
import type { SignatureServices } from './sealing.ts';
import { declineContract, signContract } from './signing-actions.ts';
import { requestCode, verifyCode } from './signing-codes.ts';
import { type GuestCaller, type SigningAccess, withSigningLink } from './signing-links.ts';
import { contractFile, contractView } from './signing-view.ts';

type Dependencies = SigningAccess & SignatureServices;

export function publicContracts(services: Dependencies) {
	return {
		view(token: string, caller: GuestCaller) {
			return withSigningLink(services, token, caller, (tx, session) => contractView(tx, session, services.now()));
		},
		pdf(token: string, caller: GuestCaller, sealed: boolean) {
			return withSigningLink(services, token, caller, (tx, session) => contractFile(tx, services, session, sealed));
		},
		requestOtp(token: string, caller: GuestCaller) {
			return withSigningLink(services, token, caller, (tx, session) => requestCode(tx, services, session));
		},
		async verifyOtp(token: string, code: string, sessionId: string, caller: GuestCaller) {
			const proof = await withSigningLink(services, token, caller, (tx, session) =>
				verifyCode(tx, services, session, code, sessionId),
			);
			// A rejected code still counts. Raise the API error only after the attempt is committed.
			if (!proof) throw new ApiError(400, 'error.ws.invalid_code');
			return { proof };
		},
		submit(token: string, input: Submit, caller: GuestCaller) {
			return withSigningLink(services, token, caller, (tx, session) =>
				signContract(tx, services, session, token, input, caller),
			);
		},
		decline(token: string, reason: string | undefined, caller: GuestCaller) {
			return withSigningLink(services, token, caller, (tx, session) => declineContract(tx, services, session, reason));
		},
	};
}
