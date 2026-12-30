import { memoryFiles } from './files.ts';
import { roleFor } from '../../src/lib/data/account.ts';
import { demoAccount } from '../../src/lib/demo/account/operations.ts';
import { mockDatabase } from '../../src/lib/demo/database.ts';
import { type StorageLike } from '../../src/lib/data/database.ts';
import { createSeed, demoPassword, demoRowsFor } from '../../src/lib/demo/seed.ts';
import { ContractDemoStore } from '../../src/lib/demo/contracts/store.ts';
import { demoRepositories } from '../../src/lib/demo/repositories.ts';
import { moduleBooked, roleGrants } from '@clinks/domain/permissions';
import type { TenantId, UserId } from '@clinks/domain/ids';

class MemoryStorage implements StorageLike {
	values = new Map<string, string>();
	limit = Number.POSITIVE_INFINITY;
	getItem(key: string) {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		if (value.length > this.limit) throw new Error('QuotaExceededError');
		this.values.set(key, value);
	}
	removeItem(key: string) {
		this.values.delete(key);
	}
}

export const localize = (key: string) => `[${key}]`;

export function setup(options: { failureRate?: number; offline?: boolean } = {}) {
	const storage = new MemoryStorage();
	const conditions = {
		minLatency: 0,
		maxLatency: 0,
		failureRate: options.failureRate ?? 0,
		offline: options.offline ?? false,
	};
	const caller = { userId: null as UserId | null, tenantId: null as TenantId | null };
	const db = mockDatabase({
		context: { tenantId: () => caller.tenantId, actorId: () => caller.userId },
		storage,
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => conditions,
		localize,
		sleep: async () => undefined,
		random: () => 0.5,
	});
	const context = {
		tenantId: () => caller.tenantId,
		actorId: () => caller.userId,
		can: (permission: Parameters<typeof roleGrants>[1]) =>
			roleGrants(roleFor(db, caller.userId, caller.tenantId), permission),
		booked: (module: Parameters<typeof moduleBooked>[1]) => {
			const tenant = db.table('tenants').find((row) => row.id === caller.tenantId);
			return tenant ? moduleBooked(tenant, module) : false;
		},
		localize,
	};
	const files = memoryFiles();
	const contracts = new ContractDemoStore(db, context, { storage, files: files.storage });
	const services = demoRepositories(db, context, contracts);

	const account = demoAccount(
		db,
		{ userId: () => caller.userId, tenantId: () => caller.tenantId, localize },
		{ password: demoPassword, starterRows: demoRowsFor },
	);
	const as = (email: string, tenantName?: string) => {
		const user = db.table('users').find((row) => row.email === email)!;
		caller.userId = user.id;
		const memberships = db.table('memberships').filter((row) => row.userId === user.id);
		const tenant = db
			.table('tenants')
			.find((row) =>
				tenantName ? row.name === tenantName : memberships.some((membership) => membership.tenantId === row.id),
			);
		caller.tenantId = tenant?.id ?? null;
		return user;
	};
	return { db, ...services, account, as, storage, conditions, contracts, context, contractFiles: files };
}
