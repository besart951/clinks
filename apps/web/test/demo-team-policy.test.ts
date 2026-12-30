import { expect, it } from 'vitest';
import { setup } from './support/demo.ts';

async function team() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const { members, roles } = await env.account.members();
	const manager = members.find((row) => row.role.kind === 'user')!;
	const admin = members.find((row) => row.role.kind === 'administrator')!;
	const role = await env.account.saveRole({
		id: null,
		name: 'Teamleitung',
		permissions: ['team.manage', 'roles.manage', 'spitex.read'],
	});
	const finance = await env.account.saveRole({ id: null, name: 'Buchhaltung', permissions: ['finance.write'] });
	const invitation = await env.account.invite('admin-invite@example.ch', admin.role.id);
	await env.account.changeMember(manager.membership.id, { roleId: role.id });
	env.as(manager.user.email, 'Stille Physio');
	return { env, account: env.account, role, finance, manager, admin, invitation, roles };
}

it('limits team changes to the current manager’s own grants', async () => {
	const { env, account, finance, manager, admin, role } = await team();
	const denied = { code: 'forbidden' };
	await expect(account.changeMember(manager.membership.id, { roleId: finance.id })).rejects.toMatchObject(denied);
	await expect(account.changeMember(admin.membership.id, { jobTitle: 'Edited' })).rejects.toMatchObject(denied);
	await expect(account.signOutMember(admin.membership.id)).rejects.toMatchObject(denied);
	const saved = env.db.table('memberships').find((m) => m.id === manager.membership.id);
	expect(saved?.roleId).toBe(role.id);
});

it('checks existing and requested rights for each role change', async () => {
	const { account, finance } = await team();
	const denied = { code: 'forbidden' };
	await expect(
		account.saveRole({ id: null, name: 'Verwaltung', permissions: ['settings.manage'] }),
	).rejects.toMatchObject(denied);
	await expect(account.saveRole({ id: finance.id, name: 'Neu', permissions: ['team.manage'] })).rejects.toMatchObject(
		denied,
	);
	await expect(account.deleteRole(finance.id)).rejects.toMatchObject(denied);
	await expect(account.saveRole({ id: null, name: 'Eigen', permissions: ['spitex.own.read'] })).resolves.toMatchObject({
		name: 'Eigen',
	});
});

it('protects privileged invitations on creation, resend and revocation', async () => {
	const { account, invitation, admin, role } = await team();
	const denied = { code: 'forbidden' };
	await expect(account.invite('foreign@example.ch', admin.role.id)).rejects.toMatchObject(denied);
	await expect(account.resendInvitation(invitation.id)).rejects.toMatchObject(denied);
	await expect(account.revokeInvitation(invitation.id)).rejects.toMatchObject(denied);
	const allowed = await account.invite('delegated@example.ch', role.id);
	await account.resendInvitation(allowed.id);
	await account.revokeInvitation(allowed.id);
	await expect(account.resendInvitation(allowed.id)).rejects.toMatchObject({ code: 'not_found' });
	await expect(account.revokeInvitation(allowed.id)).rejects.toMatchObject({ code: 'not_found' });
});

it('retains historical role references, including invitations', async () => {
	const { env, account, role } = await team();
	const delegated = await account.saveRole({ id: null, name: 'Delegiert', permissions: role.permissions });
	const invitation = await account.invite('has-invite@example.ch', delegated.id);
	await expect(account.deleteRole(delegated.id)).rejects.toMatchObject({ code: 'validation' });
	await account.revokeInvitation(invitation.id);
	await expect(account.deleteRole(delegated.id)).rejects.toMatchObject({ code: 'validation' });
	expect(env.db.table('roles').some((row) => row.id === delegated.id)).toBe(true);
});

it('checks the current product when resending a pending invitation or reactivating a member', async () => {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const { members, roles } = await env.account.members();
	const tenant = env.db.table('tenants').find((t) => t.id === env.context.tenantId())!;
	const member = members.find((row) => row.role.kind === 'user')!.membership;
	const therapy = roles.find((r) => r.template === 'physio.therapy')!;
	const invitation = await env.account.invite('physio-invite@example.ch', therapy.id);
	await env.account.changeMember(member.id, { roleId: therapy.id, status: 'inactive' });
	tenant.enabledModules = tenant.enabledModules.filter((m) => m !== 'physio');
	await expect(env.account.resendInvitation(invitation.id)).rejects.toMatchObject({ code: 'validation' });
	await expect(env.account.changeMember(member.id, { status: 'active' })).rejects.toMatchObject({ code: 'validation' });
	await expect(env.account.revokeInvitation(invitation.id)).resolves.toBeUndefined();
});
