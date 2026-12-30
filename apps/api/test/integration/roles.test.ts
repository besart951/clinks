import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { duringChange } from './concurrent-write.ts';
import { password, startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

it('adds the role templates of booked products, hides them without the product and resets them', async () => {
	const admin = await api.administrator('roles-admin@example.ch', 'Home-Care24');
	const call = (method: string, path: string, body?: unknown) =>
		admin.browser.call(method, path, { token: admin.token, body });
	const team = (await call('GET', '/tenant/team')).body;
	const byTemplate = (key: string) => team.roles.find((role: { template: string | null }) => role.template === key);
	const care = byTemplate('spitex.care');
	assert.equal(care.name, 'Spitex-Pflege');
	assert.deepEqual(care.permissions, ['spitex.own.read', 'time.track']);
	assert.ok(byTemplate('physio.therapy'));

	// Changed, then back to the template; name and id stay.
	assert.equal(
		(
			await call('POST', '/tenant/roles', {
				id: care.id,
				name: 'Pflege',
				permissions: ['spitex.own.read', 'contacts.read'],
			})
		).status,
		200,
	);
	assert.equal((await call('POST', `/tenant/roles/${care.id}/reset`)).status, 204);
	const reset = (await call('GET', '/tenant/team')).body.roles.find((role: { id: string }) => role.id === care.id);
	assert.equal(reset.name, 'Pflege');
	assert.deepEqual(reset.permissions, ['spitex.own.read', 'time.track']);

	// Without Physio its templates cannot be given to anyone.
	await api.owner
		.updateTable('tenants')
		.set({ enabledModules: ['planner', 'mail', 'finance', 'spitex'] })
		.where('id', '=', admin.tenantId)
		.execute();
	const therapy = byTemplate('physio.therapy');
	const invited = await call('POST', '/tenant/invitations', { email: 'therapist@example.ch', roleId: therapy.id });
	assert.equal(invited.status, 409, JSON.stringify(invited.body));
	assert.equal((await call('POST', '/tenant/invitations', { email: 'nurse@example.ch', roleId: care.id })).status, 201);

	// A non-admin with roles.manage cannot reset a template role whose current rights exceed their own.
	await call('POST', '/tenant/roles', {
		id: care.id,
		name: 'Pflege',
		permissions: ['spitex.own.read', 'finance.write'],
	});
	const roleManager = await api.member(admin, 'role-mgr@example.ch', ['roles.manage']);
	assert.equal(
		(await roleManager.browser.call('POST', `/tenant/roles/${care.id}/reset`, { token: roleManager.token })).status,
		403,
	);
});

it('checks the booked products when an invitation is accepted and keeps a refused link usable', async () => {
	const { browser, token, tenantId } = await api.administrator('invites-owner@example.ch', 'Invitations');
	const role = await api.owner
		.selectFrom('roles')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('template', '=', 'physio.therapy')
		.executeTakeFirstOrThrow();
	const email = 'invited-therapy@example.ch';
	const invite = await browser.call('POST', '/tenant/invitations', { token, body: { email, roleId: role.id } });
	assert.equal(invite.status, 201);
	const link = api.linkTokenIn(email);
	const accept = () =>
		api
			.client()
			.call('POST', `/invitations/${link}/accept`, { body: { firstName: 'Nora', lastName: 'Muster', password } });
	const { enabledModules } = await api.owner
		.selectFrom('tenants')
		.select('enabledModules')
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const refusal = await duringChange(
		api.owner,
		(tx) =>
			tx
				.updateTable('tenants')
				.set({ enabledModules: enabledModules.filter((m) => m !== 'physio') })
				.where('id', '=', tenantId)
				.execute(),
		accept,
	);
	assert.equal(refusal.status, 409);
	assert.equal(
		await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst(),
		undefined,
	);
	assert.equal((await browser.call('POST', `/tenant/invitations/${invite.body.id}/resend`, { token })).status, 409);
	await api.owner.updateTable('tenants').set({ enabledModules }).where('id', '=', tenantId).execute();
	assert.equal((await accept()).status, 200);
});

it('requires the product again when reactivating a member with a template role', async () => {
	const admin = await api.administrator('therapy-team@example.ch', 'Physio');
	const email = 'returning-therapy@example.ch';
	const { id: roleId } = await api.owner
		.selectFrom('roles')
		.select('id')
		.where('tenantId', '=', admin.tenantId)
		.where('template', '=', 'physio.therapy')
		.executeTakeFirstOrThrow();
	const call = (path: string, body: unknown) => admin.browser.call('POST', path, { token: admin.token, body });
	assert.equal((await call('/tenant/invitations', { email, roleId })).status, 201);
	const response = await api.client().call('POST', `/invitations/${api.linkTokenIn(email)}/accept`, {
		body: { firstName: 'Nora', lastName: 'Neu', password },
	});
	assert.equal(response.status, 200);
	const member = await api.owner
		.selectFrom('memberships')
		.select('id')
		.where('tenantId', '=', admin.tenantId)
		.where('roleId', '=', roleId)
		.executeTakeFirstOrThrow();
	const update = (status: string) => call('/tenant/members/' + member.id, { status });
	assert.equal((await update('inactive')).status, 204);
	await api.owner
		.updateTable('tenants')
		.set({ enabledModules: ['spitex'] })
		.where('id', '=', admin.tenantId)
		.execute();
	assert.equal((await update('active')).status, 409);
	const check = await api.owner
		.selectFrom('memberships')
		.select('status')
		.where('id', '=', member.id)
		.executeTakeFirstOrThrow();
	assert.equal(check.status, 'inactive');
});
