import { compactVerify, importSPKI } from 'jose';
import { sameBytes } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import type { VerifyPhoneProof } from '../../services/ports/phone.ts';

export const verifyPhoneProof: VerifyPhoneProof = async (key, proof, text) => {
	try {
		const publicKey = await importSPKI('-----BEGIN PUBLIC KEY-----\n' + key + '\n-----END PUBLIC KEY-----', 'RS256');
		const result = await compactVerify(proof, publicKey, { algorithms: ['RS256'] });
		if (sameBytes(result.payload, Buffer.from(text))) return;
	} catch {
		/* malformed, unsupported or invalid signature */
	}
	throw forbidden();
};
