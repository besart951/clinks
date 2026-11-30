import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	canSeeContactRole,
	canSetContactRole,
	contactRoleAccess,
	contactRoles,
	isContactRole,
	rolesFromLegacyTags,
	visibleContactRoles,
	type RoleCheck,
} from '../src/contact-roles.ts';
import type { ModuleKey, Permission } from '../src/types.ts';
import { unreachable } from '../src/unreachable.ts';

function check(permissions: Permission[], modules: ModuleKey[]): RoleCheck {
	return { grants: (permission) => permissions.includes(permission), booked: (module) => modules.includes(module) };
}

describe('contact roles', () => {
	it('names a module and rights for every role', () => {
		for (const role of contactRoles) {
			const access = contactRoleAccess[role];
			assert.ok(access.see.endsWith('.read'), role);
			assert.ok(access.set.endsWith('.write'), role);
		}
	});

	it('keeps a Physio patient out of Spitex: seeing needs the module and its read right', () => {
		const spitexOffice = check(
			['contacts.read', 'contacts.write', 'spitex.read', 'spitex.write'],
			['spitex', 'physio'],
		);
		assert.equal(canSeeContactRole('client', spitexOffice), true);
		assert.equal(canSeeContactRole('patient', spitexOffice), false);
		assert.deepEqual(visibleContactRoles(spitexOffice), ['client', 'referrer']);
	});

	it('hides a role whose module is not booked, even from someone with the right', () => {
		const admin = check(['physio.read', 'physio.write', 'contacts.read'], ['spitex']);
		assert.equal(canSeeContactRole('patient', admin), false);
		assert.equal(canSetContactRole('patient', admin), false);
	});

	it('lets only who may write set a role', () => {
		const reader = check(['contacts.read', 'spitex.read'], ['spitex']);
		assert.equal(canSeeContactRole('client', reader), true);
		assert.equal(canSetContactRole('client', reader), false);
	});

	it('checks text from outside instead of casting it', () => {
		assert.equal(isContactRole('client'), true);
		assert.equal(isContactRole('Klient:in'), false);
		assert.equal(isContactRole(3), false);
	});

	it('turns the old role tags into roles and keeps the other tags', () => {
		assert.deepEqual(rolesFromLegacyTags(['Klient:in', 'VIP', ' Patient:in ', 'Klient:in']), {
			roles: ['client', 'patient'],
			tags: ['VIP'],
		});
	});

	it('makes an unhandled value a compile error and a runtime error', () => {
		const label = (role: (typeof contactRoles)[number]) => {
			switch (role) {
				case 'client':
				case 'patient':
				case 'payer':
				case 'referrer':
				case 'supplier':
					return role;
				default:
					return unreachable(role);
			}
		};
		assert.equal(label('payer'), 'payer');
		assert.throws(() => unreachable('x' as never));
	});
});
