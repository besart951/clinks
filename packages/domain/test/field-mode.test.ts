import { describe, expect, it } from 'vitest';
import { fieldAccess, fieldMode } from '../src/access/field-mode.ts';
import type { Permission } from '../src/access/modules.ts';

const holding = (...granted: Permission[]) => ({ can: (permission: Permission) => granted.includes(permission) });
const manager = holding('team.manage', 'settings.manage');
const staff = holding();

describe('fieldMode', () => {
	it('edits with the right and shows plain text without it', () => {
		expect(fieldMode(manager, 'team.manage')).toBe('edit');
		expect(fieldAccess(staff, 'team.manage')).toEqual({ mode: 'readonly', reason: 'right' });
	});

	it('hides what the person may not see', () => {
		expect(fieldMode(staff, 'team.manage', { view: 'none' })).toBe('hidden');
		expect(fieldMode(staff, 'team.manage', { view: 'own' })).toBe('hidden');
		expect(fieldMode(staff, 'team.manage', { view: 'own', own: true })).toBe('readonly');
		expect(fieldMode(manager, 'team.manage', { view: 'none' })).toBe('edit');
	});

	it('protects the person from changing their own role or target time', () => {
		expect(fieldAccess(manager, 'team.manage', { own: true, selfProtected: true })).toEqual({
			mode: 'readonly',
			reason: 'self',
		});
		expect(fieldMode(manager, 'team.manage', { own: false, selfProtected: true })).toBe('edit');
		expect(fieldMode(manager, 'team.manage', { own: true })).toBe('edit');
	});

	it('keeps the last administrator', () => {
		expect(fieldAccess(manager, 'settings.manage', { lastAdmin: true })).toEqual({
			mode: 'readonly',
			reason: 'last_admin',
		});
		// Without the right the missing right is the reason, not the last administrator.
		expect(fieldAccess(staff, 'settings.manage', { lastAdmin: true }).reason).toBe('right');
	});
});
