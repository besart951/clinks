import { ApiError } from '../src/lib/data/api-error.ts';
import type { Role } from '@clinks/domain/tenancy';
import { it, expect, vi } from 'vitest';
import { RolesModel } from '../src/lib/features/settings/roles.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { reportSource } from './support/report.ts';

async function editor() {
	const { source, env } = reportSource();
	const { roles } = await env.account.members();
	const [first, second] = roles.filter((role) => role.kind === 'custom');
	const protectedRole = roles.find((role) => role.kind === 'administrator')!;
	expect(first).toBeDefined();
	expect(second).toBeDefined();
	const refresh = vi.fn(async () => {});
	const session = { ...source.session, refresh, scopeVersion: 1 };
	const notify = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
	const rolesModel = new RolesModel({
		...workspaceActions((k) => k, notify),
		notify,
		account: env.account,
		session,
		changes: env.db,
	});
	const pending = Promise.withResolvers<Role>();
	const request = vi.spyOn(env.account, 'saveRole').mockReturnValue(pending.promise);
	return { model: rolesModel.editor, session, request, pending, first, second, notify, protectedRole };
}

it('keeps later name edits and adopts the id of a newly created role only once', async () => {
	const { model, pending, request, first } = await editor();
	model.edit(null);
	model.rename(null, 'Original');
	const save = model.save();
	expect(await model.save()).toBe(false);
	model.rename(null, 'Weiter');
	pending.resolve({ ...first, name: 'Original', permissions: ['contacts.read', 'calendar.read'] });
	expect(await save).toBe(true);
	expect(request).toHaveBeenCalledOnce();
	expect(request.mock.calls[0][0]).toEqual({
		id: null,
		name: 'Original',
		permissions: ['contacts.read', 'calendar.read'],
	});
	expect(model.editing?.id).toBe(first.id);
	expect(model.editing?.name).toBe('Weiter');
	expect(model.dirty).toBe(true);
	model.rename(first, 'Original');
	expect(model.dirty).toBe(false);
});

it('does not apply a previous response or a control for a different role to the new selection', async () => {
	const { model, pending, first, second, protectedRole } = await editor();
	model.select(first);
	model.rename(first, 'Original');
	const save = model.save();
	model.select(second);
	model.rename(second, 'Weiter');
	model.rename(first, 'Alt');
	model.rename(protectedRole, 'System');
	expect(model.editing?.name).toBe('Weiter');
	pending.resolve({ ...first, name: 'Original' });
	await save;
	expect(model.selectedId).toEqual(second.id);
	expect(model.editing?.name).toBe('Weiter');
});

it('does not refresh or report success under a different account session', async () => {
	const { model, pending, session, notify, first } = await editor();
	model.select(first);
	model.rename(first, 'Original');
	const save = model.save();
	session.scopeVersion++;
	pending.resolve({ ...first, name: 'Original' });
	await save;
	expect(session.refresh).not.toHaveBeenCalled();
	expect(notify.success).not.toHaveBeenCalled();
});

it('shows errors only for the submitted draft and clears a corrected name error', async () => {
	const { model, pending, first, second, request } = await editor();
	model.select(first);
	request.mockRejectedValueOnce(new ApiError('validation', 'invalid', { name: 'invalid' }));
	expect(await model.save()).toBe(false);
	expect(model.fields.name).toBe('invalid');
	model.rename(first, 'Korrigiert');
	expect(model.fields.name).toBeUndefined();
	const save = model.save();
	model.select(second);
	pending.reject(new Error('stale'));
	await save;
	expect(model.fields).toEqual({});
	expect(model.selectedId).toBe(second.id);
});

it('ignores an error for a name which has already been changed', async () => {
	const { model, first, pending, notify } = await editor();
	model.select(first);
	model.rename(first, 'Alt');
	const save = model.save();
	model.rename(first, 'Neu');
	pending.reject(new ApiError('validation', 'invalid', { name: 'invalid' }));
	await save;
	expect(model.dirty).toBe(true);
	expect(model.fields).toEqual({});
	expect(notify.error).not.toHaveBeenCalled();
});

it('merges only unchanged rights after saving and leaves the API copy untouched', async () => {
	const { model, first, pending, request } = await editor();
	model.edit(null);
	model.rename(null, 'Team');
	const saved = {
		...first,
		name: 'Team',
		permissions: ['contacts.read', 'calendar.read'] satisfies Role['permissions'],
	};
	const save = model.save();
	model.setLevel(null, { area: 'contacts', read: 'contacts.read', write: 'contacts.write' }, 'write');
	pending.resolve(saved);
	await save;
	expect(model.editing?.permissions).toContain('contacts.write');
	expect(saved.permissions).not.toContain('contacts.write');
	expect(request.mock.calls[0][0].permissions).not.toContain('contacts.write');
	expect(model.dirty).toBe(true);
	model.setLevel(saved, { area: 'contacts', read: 'contacts.read', write: 'contacts.write' }, 'read');
	expect(model.dirty).toBe(false);
});
