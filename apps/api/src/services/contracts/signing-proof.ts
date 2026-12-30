import { hashSecret, sameBytes } from '../../crypto.ts';
import type { Services, WithSecrets } from '../context.ts';

export function codeHash(services: WithSecrets<'deriveToken'>, id: string, code: string) {
	return hashSecret(services.secrets.deriveToken(id + ':' + code, 'contract-otp'));
}
/** Proof stays in the tab. A successful e-mail check in the audit trail cannot authorize a different visitor. */
export function sessionProof(
	services: WithSecrets<'deriveToken'>,
	tokenId: string,
	sessionId: string,
	expires: number,
) {
	const payload = sessionId + '.' + expires;
	return payload + '.' + services.secrets.deriveToken(tokenId + ':' + payload, 'contract-otp-tab');
}
export function authorized(services: Pick<Services, 'now'> & WithSecrets<'deriveToken'>, tokenId: string, proof = '') {
	const match = /^([a-f0-9-]{36})\.(\d{13})\.([A-Za-z0-9_-]{43})$/u.exec(proof);
	return (
		!!match &&
		Number(match[2]) > services.now().getTime() &&
		sameBytes(Buffer.from(proof), Buffer.from(sessionProof(services, tokenId, match[1], Number(match[2]))))
	);
}
