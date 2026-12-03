import type { DeviceSessionDto, TeamResponse } from '@clinks/contracts/auth';
import type { InvitationId, MembershipId, RoleId, SessionId, UserId } from '@clinks/domain/ids';
import type { Invitation, Membership, Role } from '@clinks/domain/types';
import type { StorageCheck, StorageSettingsInput, StorageSettingsView } from '@clinks/domain/storage';
import { roleGrants } from '@clinks/domain/permissions';
import type { RemoteAuthGateway } from '../session/remote-auth.ts';
import {
	roleFor,
	type AccountOperations,
	type BillingSelection,
	type Caller,
	type Member,
	type MemberChanges,
	type TwoFactorChange,
} from '../data/account.ts';
import { AccountApi } from './account-api.ts';
import type { ApiClient } from './api-client.ts';
import type { WorkspaceCache } from './database.ts';

type InvitationRow = Pick<Invitation, 'id' | 'email' | 'roleId' | 'status' | 'expiresAt' | 'invitedBy' | 'createdAt'>;
function stamps() {
	const now = new Date().toISOString();
	return { createdAt: now, updatedAt: now, revision: 1 };
}
export class RemoteAccountApi implements AccountOperations {
	readonly #local: AccountApi;
	readonly #db: WorkspaceCache;
	readonly #caller: Caller;
	readonly #client: ApiClient;
	readonly #auth: RemoteAuthGateway;
	constructor(db: WorkspaceCache, caller: Caller, client: ApiClient, auth: RemoteAuthGateway) {
		this.#local = new AccountApi(db, caller);
		this.#db = db;
		this.#caller = caller;
		this.#client = client;
		this.#auth = auth;
	}
	async exportTenantData() {
		const data = await this.#local.exportTenantData();
		// Mail data the synced tables do not hold: senders, consents, blocked addresses, the outbox log.
		Object.assign(data, await this.#client.request<{ [table: string]: unknown[] }>('GET', '/mail/export'));
		const role = roleFor(this.#db, this.#caller.userId(), this.#caller.tenantId());
		if (!roleGrants(role, 'team.manage') && !roleGrants(role, 'roles.manage')) return data;
		const { members, roles, invitations } = await this.members();
		return { ...data, memberships: members.map(({ membership }) => membership), roles, invitations };
	}
	async updateProfile(changes: Parameters<AccountApi['updateProfile']>[0]) {
		const { email: _, ...fields } = changes;
		await this.#client.request('POST', '/me/profile', fields);
		await this.#auth.loadAccount();
		return (await this.snapshotFor(this.#caller.userId()!)).user;
	}
	async updateTenant(changes: Parameters<AccountApi['updateTenant']>[0]) {
		await this.#client.request('POST', '/tenant/settings', changes);
		await this.#auth.loadAccount();
		return this.#db.table('tenants').find((t) => t.id === this.#caller.tenantId())!;
	}
	changePassword(currentPassword: string, newPassword: string) {
		return this.#client.request<void>('POST', '/me/password', { currentPassword, newPassword });
	}
	readonly billingLink = (selection?: BillingSelection) =>
		this.#client.request<{ url: string }>('POST', selection ? '/billing/checkout' : '/billing/portal', selection);

	startTwoFactor() {
		return this.#client.request<{ secret: string }>('POST', '/me/two-factor/setup');
	}

	async setTwoFactor({ enabled, code, password }: TwoFactorChange) {
		const userId = this.#caller.userId();
		let recoveryCodes: string[] = [];
		if (enabled) {
			const response = await this.#client.request<{ recoveryCodes: string[] }>('POST', '/me/two-factor/enable', {
				code,
			});
			recoveryCodes = response.recoveryCodes;
		} else {
			await this.#client.request('POST', '/me/two-factor/disable', { code, password });
		}
		// The server just confirmed this setting. Refreshing it with another network request could lose the one-time codes.
		const user = this.#db.table('users').find((row) => row.id === userId);
		if (user && this.#caller.userId() === userId) this.#db.merge({ users: [{ ...user, twoFactorEnabled: enabled }] });
		return recoveryCodes;
	}

	async sessions() {
		const list = await this.#client.request<DeviceSessionDto[]>('GET', '/me/sessions');
		return list
			.sort((a, b) => Number(b.current) - Number(a.current))
			.map((row) => ({
				...stamps(),
				...row,
				id: row.id as SessionId,
				userId: this.#caller.userId()!,
				location: row.ip ?? '',
			}));
	}
	async revokeSession(id: SessionId) {
		await this.#client.request('DELETE', '/me/sessions/' + id);
		this.#db.touch('sessions');
	}
	async members() {
		const tenantId = this.#caller.tenantId()!;
		const role = roleFor(this.#db, this.#caller.userId(), tenantId);
		const [team, invites] = await Promise.all([
			this.#client.request<TeamResponse>('GET', '/tenant/team'),
			roleGrants(role, 'team.manage') ? this.#client.request<InvitationRow[]>('GET', '/tenant/invitations') : [],
		]);
		const roles = team.roles.map((row) => ({ ...stamps(), ...row }) as Role);
		const members: Member[] = team.people.map(({ membership, user, access }) => ({
			membership: { ...stamps(), ...membership } as Membership,
			user: { ...user, id: user.id as UserId },
			role: roles.find((r) => r.id === membership.roleId)!,
			access,
		}));
		return {
			members,
			roles,
			invitations: invites.filter((row) => row.status === 'pending').map((row) => ({ ...stamps(), ...row, tenantId })),
		};
	}
	async invite(email: string, roleId: RoleId) {
		const row = await this.#client.request<InvitationRow>('POST', '/tenant/invitations', { email, roleId });
		this.#db.touch('invitations');
		return { ...stamps(), ...row, tenantId: this.#caller.tenantId()! };
	}
	async revokeInvitation(id: InvitationId) {
		await this.#client.request('DELETE', '/tenant/invitations/' + id);
		this.#db.touch('invitations');
	}
	async resendInvitation(id: InvitationId) {
		await this.#client.request('POST', '/tenant/invitations/' + id + '/resend');
		this.#db.touch('invitations');
	}
	async changeMember(id: MembershipId, changes: MemberChanges) {
		await this.#client.request('POST', '/tenant/members/' + id, changes);
		const member = (await this.members()).members.find((member) => member.membership.id === id)!;
		this.#db.touch('memberships');
		await this.#auth.loadAccount();
		return member.membership;
	}
	async signOutMember(id: MembershipId) {
		await this.#client.request('POST', `/tenant/members/${id}/sign-out`);
		this.#db.touch('memberships');
	}
	async saveRole(input: Parameters<AccountApi['saveRole']>[0]) {
		const { id } = await this.#client.request<{ id: RoleId }>('POST', '/tenant/roles', input);
		const role = (await this.members()).roles.find((role) => role.id === id)!;
		await this.#auth.loadAccount();
		this.#db.touch('roles');
		return role;
	}
	async resetRole(id: RoleId) {
		await this.#client.request('POST', `/tenant/roles/${id}/reset`);
		const role = (await this.members()).roles.find((role) => role.id === id)!;
		await this.#auth.loadAccount();
		this.#db.touch('roles');
		return role;
	}
	async deleteRole(id: RoleId) {
		await this.#client.request('DELETE', '/tenant/roles/' + id);
		await this.#auth.loadAccount();
		this.#db.touch('roles');
	}

	/** Storage settings and the secret live only on the server; nothing of them is cached in the browser. */
	storageSettings() {
		return this.#client.request<StorageSettingsView | null>('GET', '/tenant/storage');
	}
	saveStorageSettings(input: StorageSettingsInput) {
		return this.#client.request<StorageSettingsView | null>('POST', '/tenant/storage', input);
	}
	testStorageConnection() {
		return this.#client.request<StorageCheck>('POST', '/tenant/storage/test');
	}

	// Everything below is answered from the local cache of the signed-in account.
	snapshotFor(...args: Parameters<AccountApi['snapshotFor']>) {
		return this.#local.snapshotFor(...args);
	}
	changePlan(...args: Parameters<AccountApi['changePlan']>) {
		return this.#local.changePlan(...args);
	}
	cancelSubscription(...args: Parameters<AccountApi['cancelSubscription']>) {
		return this.#local.cancelSubscription(...args);
	}
	resumeSubscription(...args: Parameters<AccountApi['resumeSubscription']>) {
		return this.#local.resumeSubscription(...args);
	}
	updatePaymentMethod(...args: Parameters<AccountApi['updatePaymentMethod']>) {
		return this.#local.updatePaymentMethod(...args);
	}
	billingHistory(...args: Parameters<AccountApi['billingHistory']>) {
		return this.#local.billingHistory(...args);
	}
	deleteAccount(...args: Parameters<AccountApi['deleteAccount']>) {
		return this.#local.deleteAccount(...args);
	}
	platformTenants(...args: Parameters<AccountApi['platformTenants']>) {
		return this.#local.platformTenants(...args);
	}
	platformMembers(...args: Parameters<AccountApi['platformMembers']>) {
		return this.#local.platformMembers(...args);
	}
	setFeatureFlag(...args: Parameters<AccountApi['setFeatureFlag']>) {
		return this.#local.setFeatureFlag(...args);
	}
}
