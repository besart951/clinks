import { coversRole, membershipRole } from '../src/tenancy/permissions.ts';
import type { Membership, Role } from '../src/tenancy/tenancy.ts';
import { newId, type TenantId, type RoleId, type UserId, type MembershipId } from '../src/shared/ids.ts';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { moduleAllows, requiredModule, permissions, type ModuleKey } from '../src/access/modules.ts';

it('uses both the permission group and the declared booking exception', () => {
	const grouped = new Map<string, ModuleKey>([
		['booking', 'physio'],
		['physio', 'physio'],
		['spitex', 'spitex'],
		['finance', 'finance'],
		['mail', 'mail'],
		['planner', 'planner'],
	]);
	for (const permission of permissions) {
		const owner = grouped.get(permission.split('.')[0]) ?? null;
		assert.equal(requiredModule(permission), owner, permission);
		assert.equal(
			moduleAllows(permission, () => false),
			owner === null,
			permission,
		);
		assert.equal(
			moduleAllows(permission, (module) => module === owner),
			true,
			permission,
		);
	}
});
it('leaves account operations and core areas independent of optional modules', () => {
	for (const permission of [
		null,
		'settings.manage',
		'time.track',
		'calendar.read',
		'contacts.labels.manage',
		'documents.write',
	] as const)
		assert.equal(
			moduleAllows(permission, () => assert.fail('unexpected check for ' + permission)),
			true,
		);
});

it('resolves an active role only within the membership tenant', () => {
	const saved = { revision: 1, createdAt: '2026-04-01', updatedAt: '2026-04-01' };
	const role: Role = {
		...saved,
		id: newId<RoleId>(),
		tenantId: newId<TenantId>(),
		kind: 'administrator',
		name: 'Admin',
		permissions: [],
		template: null,
	};
	const member: Membership = {
		...saved,
		id: newId<MembershipId>(),
		userId: newId<UserId>(),
		tenantId: role.tenantId,
		roleId: role.id,
		status: 'active',
		jobTitle: '',
	};
	assert.equal(membershipRole([role], member), role);
	assert.equal(membershipRole([role], { ...member, status: 'inactive' }), null);
	assert.equal(membershipRole([role], { ...member, tenantId: newId<TenantId>() }), null);
	assert.equal(membershipRole([], member), null);
	assert.equal(membershipRole([role], null), null);
});

it('bounds role delegation by effective grants, including implicit rights and the administrator role', () => {
	const actor: Pick<Role, 'kind' | 'permissions'> = { kind: 'custom', permissions: ['team.manage', 'spitex.read'] };
	const administrator = { kind: 'administrator', permissions: [] } as const;
	assert.equal(coversRole(actor, { kind: 'custom', permissions: ['spitex.own.read'] }), true);
	assert.equal(coversRole(actor, { kind: 'user', permissions: ['spitex.write'] }), false);
	assert.equal(coversRole(actor, { kind: 'custom', permissions: ['unknown'] }), false);
	assert.equal(coversRole({ ...actor, permissions: [...permissions] }, administrator), false);
	assert.equal(coversRole({ kind: 'administrator', permissions: [] }, administrator), true);
	assert.equal(coversRole(null, { kind: 'custom', permissions: [] }), false);
});
