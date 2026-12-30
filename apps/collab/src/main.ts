import { createDb } from '@clinks/db/client';
import { z } from 'zod';
import { roomTokens } from './token.ts';
import { roomAccess } from './room-access.ts';
import { currentMembership, postgresRooms } from './postgres.ts';
import { collaborationServer } from './server.ts';

const env = z
	.object({
		DATABASE_URL: z.url(),
		JWKS_URL: z.url(),
		TOKEN_ISSUER: z.string(),
		TOKEN_AUDIENCE: z.string().default('clinks'),
		PORT: z.coerce.number().int().default(1234),
	})
	.parse(process.env);
const db = createDb(env.DATABASE_URL);

const authenticate = roomAccess(roomTokens(env), currentMembership(db));
const server = collaborationServer(env.PORT, authenticate, postgresRooms(db));
try {
	await server.listen();
} catch (error) {
	await db.destroy();
	throw error;
}

async function stop() {
	process.off('SIGINT', stop);
	process.off('SIGTERM', stop);
	try {
		await server.destroy();
	} finally {
		await db.destroy();
	}
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
