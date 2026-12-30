import { generateKeyPair, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import type { CreateDomainKey } from '../../services/ports/mail.ts';
const createPair = promisify(generateKeyPair);

/** The private key never leaves the adapter in plaintext. */
export function domainKeys(seal: (pem: string, context: string) => Promise<string>): CreateDomainKey {
	return async (context) => {
		const { publicKey, privateKey } = await createPair('rsa', {
			modulusLength: 2048,
			publicKeyEncoding: { type: 'spki', format: 'der' },
			privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
		});
		return {
			selector: 'clinks-' + randomBytes(3).toString('hex'),
			publicKey: publicKey.toString('base64'),
			privateKeyCiphertext: await seal(privateKey, context),
		};
	};
}
