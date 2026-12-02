import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Tx } from '@clinks/db/scope';
import type { MailBlock } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import type { Services } from '../context.ts';
import { defaultSender } from '../mail-senders.ts';
import { enqueuePrivateMail } from '../private-mail.ts';

export async function sendViewerMail(
	tx: Tx,
	services: Services,
	tenantId: string,
	email: string,
	content: { code: string } | { invitation: string },
) {
	const tenant = await tx.selectFrom('tenants').select('locale').where('id', '=', tenantId).executeTakeFirstOrThrow();
	const lang = pickLocale(tenant.locale);
	const subject = translate(lang, 'mail.media_viewer.subject');
	const blocks: MailBlock[] =
		'code' in content
			? [{ kind: 'text', text: translate(lang, 'mail.media_viewer.code', { code: content.code }) }]
			: [
					{
						kind: 'button',
						label: translate(lang, 'mail.media_viewer.open'),
						href: webLink(services.config.WEB_ORIGIN, publicRoutes.mediaViewer(tenantId, 'physio', content.invitation)),
					},
				];
	return enqueuePrivateMail(tx, services, tenantId, {
		kind: 'system',
		mediaScope: 'physio',
		to: email,
		file: false,
		subject,
		content: { blocks },
		sender: await defaultSender(tx, 'business'),
	});
}
