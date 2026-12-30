import assert from 'node:assert/strict';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/data/api-error.ts';
import { MockAuthGateway } from '../src/lib/demo/account/auth-gateway.ts';
import { demoPassword } from '../src/lib/demo/seed.ts';
import { demoVisitReserve } from '../src/lib/demo/spitex/reserve.ts';
import { localize, setup } from './support/demo.ts';
describe('account API', () => {
	it('signs in with the demo password only', async () => {
		const env = setup();
		await assert.rejects(
			env.account.signIn('besi@stille.ch', 'wrong'),
			(error: ApiError) => error.message === '[error.invalid_credentials]',
		);
		assert.equal((await env.account.signIn('BESI@stille.ch', demoPassword)).firstName, 'Besi');
	});

	it('returns only the declared user fields and hides invitations from regular members', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { members, roles } = await env.account.members();
		const fields = ['id', 'firstName', 'lastName', 'email', 'avatarColor', 'avatarDataUrl'].sort();
		for (const member of members) expect(Object.keys(member.user).sort()).toEqual(fields);
		const userRole = roles.find((row) => row.kind === 'user')!;
		await env.account.invite('pending@example.ch', userRole.id);
		const regular = members.find((row) => row.role.kind === 'user')!;
		env.as(regular.user.email, 'Stille Physio');
		const visible = await env.account.members();
		expect(visible.invitations).toEqual([]);
		expect(visible.members.every((row) => row.access === null)).toBe(true);
	});
	it('rejects a role from another tenant on invitation and member change', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const foreign = env.db.table('roles').find((role) => role.tenantId !== env.context.tenantId())!;
		const { members } = await env.account.members();
		const user = members.find((member) => member.role.kind !== 'administrator')!;
		await expect(env.account.invite('foreign@example.ch', foreign.id)).rejects.toMatchObject({ code: 'not_found' });
		await expect(env.account.changeMember(user.membership.id, { roleId: foreign.id })).rejects.toMatchObject({
			code: 'not_found',
		});
		expect((await env.account.members()).members).toEqual(members);
	});
	it('clears an unfinished second-factor sign-in on sign-out', async () => {
		const env = setup();
		const user = env.db.table('users').find((row) => row.email === 'besi@stille.ch')!;
		user.twoFactorEnabled = true;
		const gateway = new MockAuthGateway(env.account, localize);
		await expect(gateway.signIn(user.email, demoPassword)).resolves.toMatchObject({ status: 'two_factor' });
		await gateway.signOut();
		await expect(gateway.confirmTwoFactor('123456')).rejects.toMatchObject({ code: 'unauthorized' });
	});
	it('protects the last active administrator', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { members, roles } = await env.account.members();
		const me = members.find((member) => member.user.email === 'besi@stille.ch')!;
		const user = roles.find((role) => role.kind === 'user')!;
		await assert.rejects(
			env.account.changeMember(me.membership.id, { roleId: user.id }),
			(error: ApiError) => error.message === '[error.ws.last_administrator]',
		);
	});

	it('shows sign-ins and hands back future visits when someone is deactivated', async ({ onTestFinished }) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		onTestFinished(() => {
			vi.useRealTimers();
		});
		vi.setSystemTime(new Date('2026-11-21T10:00:00Z'));
		const env = setup();
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const { members } = await env.account.members();
		const daniel = members.find((member) => member.user.firstName === 'Daniel')!;
		assert.equal(daniel.access?.devices, 1);
		const now = new Date().toISOString();
		const ahead = (await env.api.appointments.list()).filter(
			(row) => row.kind === 'spitex' && row.assigneeId === daniel.user.id && row.start >= now,
		);
		assert.ok(ahead.length > 0);
		const reserves = demoVisitReserve(env.db, env.context);
		const open = await env.api.appointments.update(ahead[0].id, ahead[0].revision, { assigneeId: null });
		const ruth = members.find((member) => member.user.firstName === 'Ruth')!;
		const queue = await reserves.save(open.id, open.revision, [daniel.user.id, ruth.user.id]);
		const confirmed = await reserves.decide(open.id, queue.revision, daniel.user.id, 'confirm');
		expect(confirmed.confirmedUserId).toBe(daniel.user.id);
		await env.account.changeMember(daniel.membership.id, { status: 'inactive', releaseVisits: true });
		const reopened = await reserves.get(open.id);
		expect(reopened.confirmedUserId).toBeNull();
		expect(reopened.candidates).toEqual([
			{ userId: daniel.user.id, status: 'declined' },
			{ userId: ruth.user.id, status: 'pending' },
		]);
		const after = await env.api.appointments.list((row) => ahead.some((visit) => visit.id === row.id));
		assert.ok(after.every((row) => row.assigneeId === null));
		const changed = (await env.account.members()).members.find((member) => member.user.id === daniel.user.id)!;
		assert.equal(changed.access?.devices, 0);
		const log = await env.api.audit.list((entry) => entry.target.id === daniel.membership.id);
		assert.deepEqual(
			log.map((entry) => entry.action),
			['membership.deactivated'],
		);
	});

	it('runs the invitation flow end to end', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { roles } = await env.account.members();
		const invitation = await env.account.invite('neu@example.ch', roles.find((role) => role.kind === 'user')!.id);
		await assert.rejects(
			env.account.invite('sandra.roth@stille.ch', invitation.roleId),
			(error: ApiError) => error.fields.email === '[error.ws.already_member]',
		);
		const details = await env.account.invitationDetails(invitation.id);
		assert.equal(details.tenantName, 'Stille Physio');
		assert.equal(details.existingUser, false);
		await env.account.acceptInvitation(invitation.id, { firstName: 'Neu', lastName: 'Person' });
		assert.equal((await env.account.signIn('neu@example.ch', demoPassword)).firstName, 'Neu');
		await assert.rejects(env.account.invitationDetails(invitation.id));
	});

	it('keeps the protected roles unchanged', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { roles } = await env.account.members();
		const administrator = roles.find((role) => role.kind === 'administrator')!;
		await assert.rejects(
			env.account.saveRole({ id: administrator.id, name: 'X', permissions: [] }),
			(error: ApiError) => error.message === '[error.ws.protected_role]',
		);
		const custom = await env.account.saveRole({ id: null, name: 'Praktikum', permissions: ['contacts.read'] });
		await env.account.deleteRole(custom.id);
	});

	it('checks the current caller for every operation on the same billing instance', async () => {
		const env = setup();
		const billing = env.account.billing;
		assert.equal(billing.kind, 'in_app');
		env.as('besi@stille.ch', 'Stille Physio');
		const tenant = await billing.cancelSubscription();
		assert.ok(tenant.cancelledAt);
		assert.equal((await billing.history()).length, 6);
		env.as('jonas.keller@stille.ch');
		await assert.rejects(billing.history(), (error: ApiError) => error.code === 'unauthorized');
		await assert.rejects(billing.resumeSubscription(), (error: ApiError) => error.code === 'unauthorized');
		assert.equal(env.db.table('tenants').find((row) => row.id === tenant.id)?.cancelledAt, tenant.cancelledAt);
	});

	it('only lets super administrators into the platform view', async () => {
		const env = setup();
		env.as('besi@stille.ch');
		await assert.rejects(env.account.platform.tenants());
		env.as('admin@clinks.ch');
		assert.equal((await env.account.platform.tenants()).length, 2);
	});
});

describe('storage settings', () => {
	const infomaniak = {
		provider: 'infomaniak' as const,
		endpoint: 'https://s3.pub1.infomaniak.cloud',
		region: 'dc3-a',
		bucket: 'stille-physio-docs',
		accessKeyId: 'EC2ACCESS',
		secretAccessKey: '',
		pathStyle: true,
		acknowledgeLocation: false,
	};

	it('keeps the secret on the server and asks for it again for a new key', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		assert.equal(await env.account.storageSettings(), null);
		await assert.rejects(
			env.account.saveStorageSettings(infomaniak),
			(error: ApiError) => error.fields.secretAccessKey === '[error.ws.required]',
		);
		const saved = await env.account.saveStorageSettings({ ...infomaniak, secretAccessKey: 'top-secret-9876' });
		assert.equal(saved?.secretHint, '9876');
		assert.equal('secretAccessKey' in saved!, false);
		const kept = await env.account.saveStorageSettings({ ...infomaniak, bucket: 'stille-physio-archive' });
		assert.equal(kept?.secretHint, '9876');
		await assert.rejects(env.account.saveStorageSettings({ ...infomaniak, accessKeyId: 'OTHER' }));
		const exported = JSON.stringify(await env.account.exportTenantData());
		assert.equal(exported.includes('top-secret-9876'), false);
	});

	it('requires consent before health data leaves Switzerland', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const r2 = {
			...infomaniak,
			provider: 'cloudflare' as const,
			endpoint: 'https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com',
			region: 'auto',
			secretAccessKey: 'r2-secret',
		};
		await assert.rejects(
			env.account.saveStorageSettings({ ...r2, endpoint: 'https://.eu.r2.cloudflarestorage.com' }),
			(error: ApiError) => error.fields.endpoint === '[error.ws.storage_cloudflare_account]',
		);
		await assert.rejects(
			env.account.saveStorageSettings(r2),
			(error: ApiError) => error.fields.acknowledgeLocation === '[error.ws.storage_location_consent]',
		);
		const saved = await env.account.saveStorageSettings({ ...r2, acknowledgeLocation: true });
		assert.ok(saved?.locationAcknowledgedAt);
		assert.equal((await env.account.testStorageConnection()).ok, true);
		assert.equal(await env.account.saveStorageSettings({ ...infomaniak, provider: 'clinks' }), null);
		assert.equal(await env.account.storageSettings(), null);
	});

	it('is per tenant and only for administrators', async () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		await env.account.saveStorageSettings({ ...infomaniak, secretAccessKey: 'physio-only' });
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		assert.equal(await env.account.storageSettings(), null);
		env.as('jonas.keller@stille.ch');
		await assert.rejects(env.account.storageSettings(), (error: ApiError) => error.code === 'unauthorized');
	});
});
