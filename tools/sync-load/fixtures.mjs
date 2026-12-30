import { templateFor } from '../../packages/domain/src/tenancy/products.ts';
import { lead } from './role.mjs';
import { administratorPermissions } from '../../packages/domain/src/tenancy/permissions.ts';
import { randomBytes } from 'node:crypto';
import { uuid } from '../../apps/api/src/crypto.ts';
import { TokenService } from '../../apps/api/src/tokens.ts';
import { createDb } from '../../packages/db/src/client.ts';
import { migrate } from '../../packages/db/src/migrate.ts';
import { moduleKeys } from '../../packages/domain/src/access/modules.ts';

export function labUrl({ LAB_DB, LAB_PASSWORD }) {
	if (!/^load_clinksload[a-f0-9]{32}$/.test(LAB_DB) || !/^[a-f0-9]{48}$/.test(LAB_PASSWORD))
		throw Error('Expected a fresh load-test database');
	return 'postgres://postgres:' + LAB_PASSWORD + '@postgres:5432/' + LAB_DB;
}

async function seedContactsAndAppointments(tx, tenantId) {
	const people = Array.from({ length: 4 }, (_, i) => ({
		id: uuid(),
		tenantId,
		kind: 'person',
		displayName: 'Lena Muster' + i,
	}));
	await tx.insertInto('parties').values(people).execute();
	await tx
		.insertInto('party_people')
		.values(people.map(({ id }, i) => ({ id, tenantId, partyId: id, firstName: 'Lena', lastName: 'Muster' + i })))
		.execute();
	await tx
		.insertInto('appointments')
		.values(
			people.map(({ id }, i) => ({
				id: uuid(),
				tenantId,
				partyId: id,
				kind: 'meeting',
				title: 'Termin ' + i,
				status: 'planned',
				startsAt: new Date(Date.UTC(2026, 11, 15, 8 + i)),
				endsAt: new Date(Date.UTC(2026, 11, 15, 8 + i, 30)),
			})),
		)
		.execute();
}

async function seedAccounts(tx, team, tenantId, roleId, planning) {
	for (let i = 0; i < 10; i++) {
		const userId = uuid();
		await tx
			.insertInto('users')
			.values({ id: userId, email: team + '-' + i + '@example.invalid', emailVerifiedAt: new Date() })
			.execute();
		await tx
			.insertInto('memberships')
			.values({ id: uuid(), tenantId, userId, roleId: planning && i >= 5 ? planning : roleId })
			.execute();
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
}

async function seed(tx, team, role, mixed) {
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
	async function addRole(id, template) {
		await tx
			.insertInto('roles')
			.values({
				id,
				tenantId,
				kind: template ? 'custom' : 'administrator',
				name: template?.name['de-CH'] ?? 'Admin',
				permissions: [...(template?.permissions ?? administratorPermissions)],
			})
			.execute();
	}
	await addRole(roleId, role);
	const planning = mixed ? uuid() : null;
	if (planning) {
		await addRole(planning, templateFor('spitex.planning'));
		await seedContactsAndAppointments(tx, tenantId);
	}
	await seedAccounts(tx, team, tenantId, roleId, planning);
	await tx
		.insertInto('tasks')
		.values(
			Array.from({ length: mixed ? 4 : 12 }, (_, sortOrder) => ({
				id: uuid(),
				tenantId,
				title: mixed ? 'Aufgabe ' + sortOrder : 'initial',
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

export async function sessions(mixed = false) {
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
			.innerJoin('roles as role', 'role.id', 'm.roleId')
			.select(['role.permissions', 'r.familyId', 'r.userId', 'r.tenantId', 'm.roleId'])
			.orderBy('r.tenantId')
			.orderBy('r.userId')
			.execute();
		const tasks = await db.selectFrom('tasks').select(['tenantId', 'id']).orderBy('sortOrder').execute();
		const parties = mixed ? await db.selectFrom('parties').select(['tenantId', 'id']).orderBy('id').execute() : [];
		const appointments = mixed
			? await db.selectFrom('appointments').select(['tenantId', 'id']).orderBy('id').execute()
			: [];
		return await Promise.all(
			users.map(async ({ permissions, familyId, userId, tenantId, roleId }) => {
				const { token } = await tokens.issue({ sub: userId, sid: familyId, tenant_id: tenantId, role: roleId });
				const ids = (rows) => rows.filter((t) => t.tenantId === tenantId).map((t) => t.id);
				const own = permissions.includes('planner.read') ? ids(tasks) : [];
				return {
					userId,
					tenantId,
					token,
					tasks: own,
					rows: mixed ? { tasks: own, parties: ids(parties), appointments: ids(appointments) } : undefined,
				};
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
			const mixed = process.argv[2] === 'capacity';
			const count = mixed ? Number(process.argv[3]) / 10 : 10;
			for (let team = 0; team < count; team++)
				await seed(tx, team, mixed || process.argv[2] === 'role' ? lead : null, mixed);
		});
	} finally {
		await db.destroy();
	}
}
