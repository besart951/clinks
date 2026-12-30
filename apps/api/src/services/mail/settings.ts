import { mailDomainView, mailSenderView, type MailSettingsView } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { randomLocalPart } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import type { CreateDomainKey } from '../ports/mail.ts';
import { domainSettings } from './domain-settings.ts';
import { spfInclude } from './domains.ts';
import { senderSettings } from './sender-settings.ts';
import { mailAdministration, recordChange } from './settings-access.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter' | 'relay' | 'resolveTxt'> &
	WithConfig<'INBOUND_DOMAIN' | 'MAIL_SPF_INCLUDE'>;

export function mailSettings(services: Dependencies, issueKey: CreateDomainKey) {
	const access = mailAdministration(services.db);
	const relay = !!services.relay;
	async function view(tx: Tx, tenantId: string): Promise<MailSettingsView> {
		const domains = await tx.selectFrom('mailDomains').selectAll().orderBy('createdAt').execute();
		const senders = await tx.selectFrom('mailSenders').selectAll().orderBy('kind').orderBy('address').execute();
		const verified = new Set(domains.filter((domain) => domain.status === 'verified').map((domain) => domain.id));

		const domain = services.config.INBOUND_DOMAIN;
		const filing = domain
			? await tx
					.selectFrom('auth.mailInboundAddresses')
					.select('localPart')
					.where('tenantId', '=', tenantId)
					.where('active', '=', true)
					.executeTakeFirst()
			: undefined;
		return {
			relay,
			filingAddress: filing ? `${filing.localPart}@${domain}` : null,
			domains: domains.map((domain) => mailDomainView(domain, spfInclude(services))),
			senders: senders.map((sender) => mailSenderView(sender, relay && verified.has(sender.domainId))),
		};
	}
	return {
		...domainSettings(services, access, issueKey),
		...senderSettings(access.change, relay),
		settings(claims: AccessClaims) {
			return access.read(claims, (tx, scope) => view(tx, scope.tenantId));
		},
		/** A new filing address; the old one stops filing at once (e.g. after it leaked into spam lists). */
		rotateFilingAddress(claims: AccessClaims, caller: Caller) {
			return access.change(claims, async (tx, scope) => {
				if (!services.config.INBOUND_DOMAIN) throw new ApiError(409, 'error.ws.mail_inbound_off');
				await tx
					.updateTable('auth.mailInboundAddresses')
					.set({ active: false })
					.where('tenantId', '=', scope.tenantId)
					.where('active', '=', true)
					.execute();
				await tx
					.insertInto('auth.mailInboundAddresses')
					.values({ localPart: `ablage-${randomLocalPart(10)}`, tenantId: scope.tenantId, createdBy: scope.userId })
					.execute();
				await recordChange(tx, scope, caller, 'mail_filing.rotated', scope.tenantId);
				return view(tx, scope.tenantId);
			});
		},
	};
}
