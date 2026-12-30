import { duringChange } from './concurrent-write.ts';
import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { password, startApi, type Api } from './harness.ts';

let api: Api;

beforeAll(async () => {
	api = await startApi();
});

afterAll(async () => {
	await api?.stop();
});

describe('tenants', () => {
	it('keeps a session scope stable across rotations and replaces it on a tenant switch', async () => {
		const { browser, token } = await api.administrator('renewal-scope@example.ch', 'Praxis West');
		const refresh = async () => {
			const result = await browser.call('POST', '/auth/refresh', { body: {} });
			assert.equal(result.status, 200);
			assert.equal(typeof result.body.scopeKey, 'string');
			return result.body.scopeKey;
		};
		const first = await refresh();
		assert.equal(await refresh(), first);
		const created = await browser.call('POST', '/tenants', {
			token,
			body: { name: 'Praxis East', industry: 'physio', modules: ['physio'] },
		});
		assert.equal(created.status, 201);
		const change = await browser.call('POST', '/me/tenant', { token, body: { tenantId: created.body.tenantId } });
		assert.equal(change.status, 200);
		assert.notEqual(change.body.scopeKey, first);
		assert.equal(await refresh(), change.body.scopeKey);
	});

	it('creates a tenant at onboarding with the caller as administrator', async () => {
		const { token, tenantId } = await api.administrator('owner@example.ch', 'Praxis Nord');
		const me = await api.client().call('GET', '/me', { token });
		assert.equal(me.body.tenantId, tenantId);
		assert.deepEqual(
			me.body.tenants.map((tenant: { name: string }) => tenant.name),
			['Praxis Nord'],
		);
		const role = me.body.roles.find((candidate: { id: string }) => candidate.id === me.body.memberships[0].roleId);
		assert.equal(role.kind, 'administrator');
		const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
		assert.equal(claims.tenant_id, tenantId);
		assert.equal(claims.role, role.id);

		// Bootstrapped owner holds a person party + employee role + employee_facet + business email.
		const facet = await api.owner
			.selectFrom('employee_facets')
			.select(['partyId', 'userId'])
			.where('tenantId', '=', tenantId)
			.where('userId', '=', me.body.user.id)
			.executeTakeFirstOrThrow();
		const empRole = await api.owner
			.selectFrom('party_roles')
			.select('role')
			.where('partyId', '=', facet.partyId)
			.executeTakeFirstOrThrow();
		assert.equal(empRole.role, 'employee');
	});

	it('lists only active workspaces after one of two memberships is deactivated', async () => {
		const former = await api.administrator('former-admin@example.ch', 'Previous workplace');
		const member = await api.member(former, 'two-workplaces@example.ch', ['contacts.read']);
		const initial = (await member.browser.call('GET', '/me', { token: member.token })).body;
		const membership = initial.memberships[0];
		const created = await member.browser.call('POST', '/tenants', {
			token: member.token,
			body: { name: 'Current workplace', industry: 'physio', modules: ['physio'] },
		});
		assert.equal(created.status, 201);
		const active = created.body.tenantId;
		const switched = await member.browser.call('POST', '/me/tenant', {
			token: member.token,
			body: { tenantId: active },
		});
		assert.equal(switched.status, 200);
		const removed = await former.browser.call('POST', '/tenant/members/' + membership.id, {
			token: former.token,
			body: { status: 'inactive' },
		});
		assert.equal(removed.status, 204);
		for (const [token, expectedCurrent] of [
			[member.token, null],
			[switched.body.accessToken, active],
		] as const) {
			const me = await member.browser.call('GET', '/me', { token });
			assert.equal(me.status, 200);
			assert.equal(me.body.tenantId, expectedCurrent);
			assert.deepEqual(
				me.body.tenants.map((t: { id: string }) => t.id),
				[active],
			);
			assert.deepEqual(
				me.body.roles.map((r: { tenantId: string }) => r.tenantId),
				[active],
			);
			assert.deepEqual(
				me.body.memberships.map((m: { tenantId: string }) => m.tenantId),
				[active],
			);
		}
		await inScope(api.db, { tenantId: null, userId: initial.user.id }, async (tx) => {
			assert.deepEqual(await tx.selectFrom('tenants').select('id').execute(), [{ id: active }]);
			assert.deepEqual(await tx.selectFrom('roles').select('tenantId').execute(), [{ tenantId: active }]);
		});
		const team = (await former.browser.call('GET', '/tenant/team', { token: former.token })).body;
		assert.ok(
			team.people.some(
				(p: { membership: { id: string; status: string } }) =>
					p.membership.id === membership.id && p.membership.status === 'inactive',
			),
		);
	});

	it('refuses the tenant switch when the device signs out after the request starts', async () => {
		const { browser, token, tenantId } = await api.administrator('switch-revoked@example.ch', 'Switch Off');
		const { sid } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
		const result = await duringChange(
			api.owner,
			(tx) => tx.updateTable('auth.refreshTokens').set({ revokedAt: new Date() }).where('familyId', '=', sid).execute(),
			() => browser.call('POST', '/me/tenant', { token, body: { tenantId } }),
		);
		assert.equal(result.status, 401);
		assert.equal(result.body.accessToken, undefined);
	});

	it('refuses to switch into a tenant without membership', async () => {
		const a = await api.administrator('switch-a@example.ch', 'Tenant A');
		const b = await api.administrator('switch-b@example.ch', 'Tenant B');
		const result = await a.browser.call('POST', '/me/tenant', { token: a.token, body: { tenantId: b.tenantId } });
		assert.equal(result.status, 401);
	});
});

describe('tenant isolation', () => {
	it('keeps one tenant out of another tenant’s invitations and roles', async () => {
		const a = await api.administrator('iso-a@example.ch', 'Isolation A');
		const b = await api.administrator('iso-b@example.ch', 'Isolation B');
		const bRoles = (await api.client().call('GET', '/me', { token: b.token })).body.roles;
		const bInvite = await api
			.client()
			.call('POST', '/tenant/invitations', { token: b.token, body: { email: 'x@example.ch', roleId: bRoles[0].id } });
		assert.equal(bInvite.status, 201);

		const listed = await api.client().call('GET', '/tenant/invitations', { token: a.token });
		assert.deepEqual(listed.body, [], 'A sees none of B’s invitations');
		const withForeignRole = await api
			.client()
			.call('POST', '/tenant/invitations', { token: a.token, body: { email: 'y@example.ch', roleId: bRoles[0].id } });
		assert.equal(withForeignRole.status, 404, 'B’s role does not exist for A');
		const revoke = await api.client().call('DELETE', `/tenant/invitations/${bInvite.body.id}`, { token: a.token });
		assert.equal(revoke.status, 404, 'B’s invitation does not exist for A');
		const stillThere = await api.client().call('GET', '/tenant/invitations', { token: b.token });
		assert.equal(stillThere.body[0].status, 'pending');
	});

	it('stops the database itself from mixing tenants, even for an unfiltered query', async () => {
		const a = await api.administrator('db-a@example.ch', 'Database A');
		const b = await api.administrator('db-b@example.ch', 'Database B');
		const visible = await inScope(api.db, { tenantId: a.tenantId, userId: null }, (tx) =>
			tx.selectFrom('memberships').select('tenantId').execute(),
		);
		assert.deepEqual([...new Set(visible.map((row) => row.tenantId))], [a.tenantId]);
		assert.ok(!visible.some((row) => row.tenantId === b.tenantId));
	});

	it('lets only members with team rights invite', async () => {
		const owner = await api.administrator('rights@example.ch', 'Rights AG');
		const roles = (await api.client().call('GET', '/me', { token: owner.token })).body.roles;
		const userRoleId = (
			await api.owner.selectFrom('roles').select(['id', 'kind']).where('tenantId', '=', owner.tenantId).execute()
		).find((role) => role.kind === 'user')!.id;
		const invited = await api.client().call('POST', '/tenant/invitations', {
			token: owner.token,
			body: { email: 'staff@example.ch', roleId: userRoleId },
		});
		assert.equal(invited.status, 201);
		const staff = api.client();
		const accepted = await staff.call('POST', `/invitations/${api.linkTokenIn('staff@example.ch')}/accept`, {
			body: { firstName: 'Sara', lastName: 'Staff', password },
		});
		const attempt = await staff.call('POST', '/tenant/invitations', {
			token: accepted.body.session.accessToken,
			body: { email: 'friend@example.ch', roleId: roles[0].id },
		});
		assert.equal(attempt.status, 403);
	});
});

describe('invitations', () => {
	it('lets a new address join with a password and signs it in', async () => {
		const owner = await api.administrator('inviter@example.ch', 'Spitex Süd');
		const roleId = (await api.client().call('GET', '/me', { token: owner.token })).body.roles[0].id;
		await api
			.client()
			.call('POST', '/tenant/invitations', { token: owner.token, body: { email: 'new@example.ch', roleId } });
		const link = api.linkTokenIn('new@example.ch');
		assert.match(api.mailer.last('new@example.ch').text, /Spitex Süd/);

		const details = await api.client().call('GET', `/invitations/${link}`);
		assert.equal(details.body.tenantName, 'Spitex Süd');
		assert.equal(details.body.hasAccount, false);
		const browser = api.client();
		const accepted = await browser.call('POST', `/invitations/${link}/accept`, {
			body: { firstName: 'Nina', lastName: 'Neu', password },
		});
		assert.equal(accepted.status, 200);
		assert.equal(accepted.body.tenantId, owner.tenantId);
		const me = await browser.call('GET', '/me', { token: accepted.body.session.accessToken });
		assert.equal(me.body.tenantId, owner.tenantId);
		assert.equal(me.body.user.emailVerified, true);

		const empFacet = await api.owner
			.selectFrom('employee_facets')
			.select('partyId')
			.where('tenantId', '=', owner.tenantId)
			.where('userId', '=', me.body.user.id)
			.executeTakeFirst();
		assert.ok(empFacet, 'invited member gets a bootstrapped employee party');

		assert.equal((await api.client().call('GET', `/invitations/${link}`)).status, 404, 'a used link stops working');
	});

	it('makes an existing account sign in as the invited address', async () => {
		const owner = await api.administrator('inviter2@example.ch', 'Physio Ost');
		const roleId = (await api.client().call('GET', '/me', { token: owner.token })).body.roles[0].id;
		const existing = await api.signedUp('member@example.ch');
		const stranger = await api.signedUp('stranger@example.ch');
		await api
			.client()
			.call('POST', '/tenant/invitations', { token: owner.token, body: { email: 'member@example.ch', roleId } });
		const link = api.linkTokenIn('member@example.ch');
		assert.equal((await api.client().call('GET', `/invitations/${link}`)).body.hasAccount, true);

		const asStranger = await api
			.client()
			.call('POST', `/invitations/${link}/accept`, { token: stranger.token, body: { firstName: 'S', lastName: 'T' } });
		assert.equal(asStranger.status, 403);
		const asMember = await api
			.client()
			.call('POST', `/invitations/${link}/accept`, { token: existing.token, body: { firstName: 'M', lastName: 'M' } });
		assert.equal(asMember.status, 200);
		assert.equal(asMember.body.session, undefined, 'the member keeps their own session');
		const switched = await api
			.client()
			.call('POST', '/me/tenant', { token: existing.token, body: { tenantId: owner.tenantId } });
		assert.equal(switched.status, 200);
	});

	it('refuses to invite a member twice', async () => {
		const owner = await api.administrator('twice@example.ch', 'Twice GmbH');
		const roleId = (await api.client().call('GET', '/me', { token: owner.token })).body.roles[0].id;
		const result = await api
			.client()
			.call('POST', '/tenant/invitations', { token: owner.token, body: { email: 'twice@example.ch', roleId } });
		assert.equal(result.status, 409);
	});

	it('invalidates the invitation link on revoke and prevents concurrent double acceptance', async () => {
		const owner = await api.administrator('race-owner@example.ch', 'Race Praxis');
		const roleId = (await api.client().call('GET', '/me', { token: owner.token })).body.roles[0].id;

		const revocable = await api
			.client()
			.call('POST', '/tenant/invitations', { token: owner.token, body: { email: 'revoked@example.ch', roleId } });
		const revokedLink = api.linkTokenIn('revoked@example.ch');
		assert.equal(
			(await api.client().call('DELETE', `/tenant/invitations/${revocable.body.id}`, { token: owner.token })).status,
			204,
		);
		assert.equal((await api.client().call('GET', `/invitations/${revokedLink}`)).status, 404);
		const openTokens = await api.owner
			.selectFrom('auth.oneTimeTokens')
			.select('usedAt')
			.where('invitationId', '=', revocable.body.id)
			.execute();
		assert.ok(openTokens.every((row) => row.usedAt !== null));

		await api
			.client()
			.call('POST', '/tenant/invitations', { token: owner.token, body: { email: 'concurrent@example.ch', roleId } });
		const raceLink = api.linkTokenIn('concurrent@example.ch');
		const [first, second] = await Promise.all([
			api.client().call('POST', `/invitations/${raceLink}/accept`, {
				body: { firstName: 'Anna', lastName: 'Race', password },
			}),
			api.client().call('POST', `/invitations/${raceLink}/accept`, {
				body: { firstName: 'Anna', lastName: 'Race', password },
			}),
		]);
		const statuses = [first.status, second.status].sort((a, b) => a - b);
		assert.equal(statuses[0], 200);
		assert.ok(statuses[1] === 404 || statuses[1] === 409);
	});

	it('prevents non-admin team managers from resending or revoking invitations for roles above their own', async () => {
		const owner = await api.administrator('dom-owner@example.ch', 'Dominanz AG');
		const roles = (await api.client().call('GET', '/me', { token: owner.token })).body.roles as {
			id: string;
			kind: string;
		}[];
		const adminRole = roles.find((role) => role.kind === 'administrator')!;
		const invite = await api.client().call('POST', '/tenant/invitations', {
			token: owner.token,
			body: { email: 'future-admin@example.ch', roleId: adminRole.id },
		});
		assert.equal(invite.status, 201);

		const manager = await api.member(owner, 'team-mgr@example.ch', ['team.manage']);
		assert.equal(
			(
				await manager.browser.call('POST', `/tenant/invitations/${invite.body.id}/resend`, {
					token: manager.token,
				})
			).status,
			403,
		);
		assert.equal(
			(
				await manager.browser.call('DELETE', `/tenant/invitations/${invite.body.id}`, {
					token: manager.token,
				})
			).status,
			403,
		);
	});
});
