import { inScope, type Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import type { Permission } from '@clinks/domain/modules';
import type { RoleKind } from '@clinks/domain/tenancy';
import { uuid } from '../../crypto.ts';
import type { Services, WithConfig, WithSecrets } from '../context.ts';
import { keyContext, probeDomainRecords, recheckAfterMs, recordDomainCheck } from './domains.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'relay' | 'resolveTxt'> &
	WithConfig<'MAIL_SPF_INCLUDE'> &
	WithSecrets<'open'>;

/** A workspace address mails go out from; see Settings › E-Mail. */
export interface Sender {
	id: string;
	displayName: string;
	address: string;
	replyTo: string | null;
	signature: string;
}

const senderColumns = ['id', 'displayName', 'address', 'replyTo', 'signature'] as const;

/** The default business or newsletter sender, if the workspace set one up. */
export async function defaultSender(tx: Tx, kind: 'business' | 'newsletter'): Promise<Sender | null> {
	return (
		(await tx
			.selectFrom('mailSenders')
			.select(senderColumns)
			.where('kind', '=', kind)
			.where('isDefault', '=', true)
			.executeTakeFirst()) ?? null
	);
}

/**
 * How the worker sends a sender's mail: from the workspace's own address and DKIM-signed through the relay, or null
 * for the platform address (no relay, domain not verified, or it stopped verifying — then admins are told).
 * DNS verification runs outside any Postgres transaction so slow resolvers cannot hold DB connections.
 */
export async function ownIdentity(services: Dependencies, tenantId: string, senderId: string) {
	if (!services.relay) return null;
	const state = await inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const sender = await tx
			.selectFrom('mailSenders')
			.innerJoin('mailDomains', 'mailDomains.id', 'mailSenders.domainId')
			.select([
				'mailSenders.displayName',
				'mailSenders.address',
				'mailDomains.id as domainId',
				'mailDomains.domain',
				'mailDomains.selector',
				'mailDomains.dkimPublicKey',
				'mailDomains.status',
				'mailDomains.checkedAt',
			])
			.where('mailSenders.id', '=', senderId)
			.executeTakeFirst();
		if (!sender || sender.status !== 'verified') return null;
		const stale = !sender.checkedAt || services.now().getTime() - sender.checkedAt.getTime() > recheckAfterMs;
		if (stale) return { sender, stale: true as const, privateKeyCiphertext: null };
		const key = await tx
			.selectFrom('auth.mailDomainKeys')
			.select('privateKeyCiphertext')
			.where('domainId', '=', sender.domainId)
			.executeTakeFirstOrThrow();
		return { sender, stale: false as const, privateKeyCiphertext: key.privateKeyCiphertext };
	});
	if (!state) return null;
	const { sender } = state;
	let ciphertext = state.privateKeyCiphertext;
	if (state.stale) {
		const probed = await probeDomainRecords(services, sender);
		ciphertext = await inScope(services.db, { tenantId, userId: null }, async (tx) => {
			await recordDomainCheck(tx, services, sender.domainId, probed);
			if (!probed.verified) {
				await notifyAdmins(tx, services, tenantId, 'ui.ws.notification.mail_domain_failing', { domain: sender.domain });
				return null;
			}
			const key = await tx
				.selectFrom('auth.mailDomainKeys')
				.select('privateKeyCiphertext')
				.where('domainId', '=', sender.domainId)
				.executeTakeFirstOrThrow();
			return key.privateKeyCiphertext;
		});
	}
	if (!ciphertext) return null;
	return {
		from: { name: sender.displayName, address: sender.address },
		dkim: {
			domainName: sender.domain,
			keySelector: sender.selector,
			privateKey: await services.secrets.open(ciphertext, keyContext(sender.domainId)),
		},
	};
}

/** An in-app notice for everyone who manages the workspace's settings. */
async function notifyAdmins(
	tx: Tx,
	services: Dependencies,
	tenantId: string,
	key: string,
	params: Record<string, string>,
) {
	const members = await tx
		.selectFrom('memberships')
		.innerJoin('roles', 'roles.id', 'memberships.roleId')
		.select(['memberships.userId', 'memberships.tenantId', 'roles.kind', 'roles.permissions'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.status', '=', 'active')
		.execute();
	const now = services.now();
	for (const member of members) {
		const role = { kind: member.kind as RoleKind, permissions: member.permissions as Permission[] };
		if (!roleGrants(role, 'settings.manage')) continue;
		await tx
			.insertInto('notifications')
			.values({
				id: uuid(),
				tenantId: member.tenantId,
				userId: member.userId,
				kind: 'system',
				message: JSON.stringify({ key, params }),
				href: '/settings/mail',
				isRead: false,
				revision: 1,
				createdAt: now,
				updatedAt: now,
			})
			.execute();
	}
}
