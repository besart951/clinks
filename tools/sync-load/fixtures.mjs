import { lead } from './role.mjs';
import { administratorPermissions } from '../../packages/domain/src/permissions.ts';
import { randomBytes } from 'node:crypto';
import { uuid } from '../../apps/api/src/crypto.ts';
import { TokenService } from '../../apps/api/src/tokens.ts';
import { createDb } from '../../packages/db/src/client.ts';
import { migrate } from '../../packages/db/src/migrate.ts';
import { moduleKeys } from '../../packages/domain/src/modules.ts';

export function labUrl({ LAB_DB, LAB_PASSWORD }) {
	if (!/^load_clinksload[a-f0-9]{32}$/.test(LAB_DB) || !/^[a-f0-9]{48}$/.test(LAB_PASSWORD))
		throw Error('Expected a fresh load-test database');
	return 'postgres://postgres:' + LAB_PASSWORD + '@postgres:5432/' + LAB_DB;
}

async function seed(tx, team, role) {
	const tenantId = uuid(),
		roleId = uuid();
	await tx
		.insertInto('tenants')
		.values({
			id: tenantId,
			name: 'Test ' + team,
			industry: role ? 'spitex' : 'services',
			plan: 'business',
			enabledModules: moduleKeys,
			onboardingCompleted: true,
		})
		.execute();
	await tx
		.insertInto('roles')
		.values({
			id: roleId,
			tenantId,
			kind: role ? 'custom' : 'administrator',
			name: role?.name['de-CH'] ?? 'Admin',
			permissions: [...(role?.permissions ?? administratorPermissions)],
		})
		.execute();
	for (let i = 0; i < 10; i++) {
		const userId = uuid();
		await tx
			.insertInto('users')
			.values({ id: userId, email: team + '-' + i + '@example.invalid', emailVerifiedAt: new Date() })
			.execute();
		await tx.insertInto('memberships').values({ id: uuid(), tenantId, userId, roleId }).execute();
		await tx
			.insertInto('auth.refreshTokens')
			.values({
				id: uuid(),
				familyId: uuid(),
				userId,
				tenantId,
				tokenHash: randomBytes(32),
				expiresAt: new Date(Date.now() + 3600000),
			})
			.execute();
	}
	await tx
		.insertInto('tasks')
		.values(
			Array.from({ length: 12 }, (_, sortOrder) => ({
				id: uuid(),
				tenantId,
				title: 'initial',
				description: '',
				status: 'todo',
				priority: 'medium',
				assigneeIds: '[]',
				labels: '[]',
				sortOrder,
				checklist: '[]',
			})),
		)
		.execute();
}

export async function sessions() {
	const db = createDb(labUrl(process.env));
	try {
		const tokens = await TokenService.create({
			issuer: 'http://api:8787',
			audience: 'clinks',
			signingKey: process.env.SIGNING_KEY,
		});
		const users = await db
			.selectFrom('auth.refreshTokens as r')
			.innerJoin('memberships as m', 'm.userId', 'r.userId')
			.select(['r.familyId', 'r.userId', 'r.tenantId', 'm.roleId'])
			.orderBy('r.tenantId')
			.orderBy('r.userId')
			.execute();
		const tasks = await db.selectFrom('tasks').select(['tenantId', 'id']).orderBy('sortOrder').execute();
		return await Promise.all(
			users.map(async ({ familyId, userId, tenantId, roleId }) => {
				const { token } = await tokens.issue({ sub: userId, sid: familyId, tenant_id: tenantId, role: roleId });
				return { userId, tenantId, token, tasks: tasks.filter((t) => t.tenantId === tenantId).map((t) => t.id) };
			}),
		);
	} finally {
		await db.destroy();
	}
}

if (import.meta.main) {
	const url = labUrl(process.env);
	await migrate(url);
	const db = createDb(url);
	try {
		await db.transaction().execute(async (tx) => {
			for (let team = 0; team < 10; team++) await seed(tx, team, process.argv[2] === 'role' ? lead : null);
		});
	} finally {
		await db.destroy();
	}
}
