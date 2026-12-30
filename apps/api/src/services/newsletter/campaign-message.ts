import { publicRoutes, unsubscribeEndpoint, webLink } from '@clinks/contracts/public-links';
import { type Tx } from '@clinks/db/scope';
import { fillPlaceholders } from '@clinks/domain/placeholders';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import type { WithConfig, WithSecrets } from '../context.ts';
import { defaultSender } from '../mail/senders.ts';
import { unsubscribeToken } from './unsubscribe.ts';
import { type Recipient } from './campaign-audience.ts';
import { type StoredCampaign } from './campaign-record.ts';

export type CampaignLinks = WithConfig<'API_ORIGIN' | 'WEB_ORIGIN'> & WithSecrets<'seal'>;
/**
 * Writes a campaign's mails: the workspace, its newsletter sender and the texts are read once, then each recipient
 * gets their placeholders filled and their own unsubscribe link (footer and RFC 8058 headers). A test copy has no
 * contact, so its link opens a page that says the link is not valid.
 */

export async function campaignComposer(
	tx: Tx,
	services: CampaignLinks,
	tenantId: string,
	tenant: { name: string; locale: string },
	campaign: StoredCampaign,
) {
	const sender = await defaultSender(tx, 'newsletter');
	const label = translate(pickLocale(tenant.locale), 'mail.newsletter.unsubscribe');
	return async (recipient: Recipient, link: { partyId: string; campaignId: string | null } | null) => {
		const token = link ? await unsubscribeToken(services, { tenantId, ...link, email: recipient.email }) : 'test';
		const oneClick = unsubscribeEndpoint(services.config.API_ORIGIN, token);
		return {
			kind: 'campaign' as const,
			to: recipient.email,
			subject: fillPlaceholders(campaign.subject, recipient, tenant.name),
			content: {
				preheader: campaign.previewText || undefined,
				blocks: blocksFromText(fillPlaceholders(campaign.body, recipient, tenant.name)),
			},
			sender,
			partyId: link?.partyId ?? null,
			campaignId: link?.campaignId ?? undefined,
			file: false,
			headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
			extras: { unsubscribe: { label, href: webLink(services.config.WEB_ORIGIN, publicRoutes.unsubscribe(token)) } },
		};
	};
}
