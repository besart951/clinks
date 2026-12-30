import type { TenantId } from '@clinks/domain/ids';
import type { AccountSnapshot } from '../data/account.ts';
import type { SecureStorage } from '../platform/types.ts';
import type { StoredSession } from './auth-gateway.ts';

const sessionKey = 'clinks.workspace.session';
const cacheKey = 'clinks.workspace.session.cache';

function read(storage: SecureStorage, key: string): unknown {
	const raw = storage.read(key);
	if (!raw) return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSession(value: unknown): value is StoredSession {
	return (
		record(value) &&
		typeof value.userId === 'string' &&
		(value.tenantId === null || typeof value.tenantId === 'string') &&
		(value.impersonatorId === null || typeof value.impersonatorId === 'string') &&
		typeof value.verified === 'boolean'
	);
}

function isSnapshot(value: unknown): value is AccountSnapshot {
	if (!record(value) || !record(value.user) || typeof value.user.id !== 'string') return false;
	const userId = value.user.id;
	return (
		Array.isArray(value.memberships) &&
		value.memberships.every(
			(row) => record(row) && row.userId === userId && row.status === 'active' && typeof row.tenantId === 'string',
		) &&
		Array.isArray(value.tenants) &&
		value.tenants.every((row) => record(row) && typeof row.id === 'string') &&
		Array.isArray(value.roles) &&
		value.roles.every((row) => record(row) && typeof row.id === 'string' && Array.isArray(row.permissions))
	);
}

/** Persist the account projection separately from login state. Neither contains access tokens. */
export class SessionCache {
	constructor(private readonly storage: SecureStorage) {}

	stored() {
		const value = read(this.storage, sessionKey);
		return isSession(value) ? value : null;
	}

	snapshot() {
		const value = read(this.storage, cacheKey);
		return isSnapshot(value) ? value : null;
	}

	remember(snapshot: AccountSnapshot) {
		this.storage.write(cacheKey, JSON.stringify(snapshot));
	}

	save(session: StoredSession) {
		this.storage.write(sessionKey, JSON.stringify(session));
	}

	clear() {
		this.storage.remove(sessionKey);
		this.storage.remove(cacheKey);
	}
}

export function knownTenants(
	active: TenantId | null,
	tenants: readonly { id: TenantId }[],
	stored: StoredSession | null,
	cached: AccountSnapshot | null,
) {
	const ids = new Set(tenants.map((tenant) => tenant.id));
	if (active) ids.add(active);
	if (stored?.tenantId) ids.add(stored.tenantId);
	for (const tenant of cached?.tenants ?? []) ids.add(tenant.id);
	return [...ids];
}
