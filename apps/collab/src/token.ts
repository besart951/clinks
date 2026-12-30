import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import type { VerifyToken } from './room-access.ts';
const claims = z.object({ sub: z.uuid(), tenant_id: z.uuid(), sid: z.uuid(), exp: z.number() });

export function roomTokens(env: { JWKS_URL: string; TOKEN_ISSUER: string; TOKEN_AUDIENCE: string }): VerifyToken {
	const keys = createRemoteJWKSet(new URL(env.JWKS_URL));
	return async (token) => {
		const { payload } = await jwtVerify(token, keys, {
			issuer: env.TOKEN_ISSUER,
			audience: env.TOKEN_AUDIENCE,
			algorithms: ['EdDSA'],
		});

		const { sub, tenant_id, sid, exp } = claims.parse(payload);
		return { userId: sub, tenantId: tenant_id, familyId: sid, exp };
	};
}
