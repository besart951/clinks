import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Tx } from '@clinks/db/scope';
import type { MailBlock } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { WithConfig, WithSecrets } from '../context.ts';
import { defaultSender } from '../mail/senders.ts';
import { enqueuePrivateMail } from '../mail/private.ts';

type Dependencies = WithConfig<'WEB_ORIGIN'> & WithSecrets<'seal'>;

export function viewerNotices(services: Dependencies) {
	async function send(
		tx: Tx,
		{ tenantId, scope }: ViewerContext,
		email: string,
		content: { code: string } | { invitation?: string },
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
							href: webLink(services.config.WEB_ORIGIN, publicRoutes.mediaViewer(tenantId, scope, content.invitation)),
						},
					];
		await enqueuePrivateMail(tx, services, tenantId, {
			kind: 'system',
			mediaScope: scope,
			to: email,
			file: false,
			subject,
			content: { blocks },
			sender: await defaultSender(tx, 'business'),
		});
	}

	return {
		plan: (tx: Tx, context: ViewerContext, email: string) => send(tx, context, email, {}),
		invite: (tx: Tx, context: ViewerContext, email: string, invitation: string) =>
			send(tx, context, email, { invitation }),
		code: (tx: Tx, context: ViewerContext, email: string, code: string) => send(tx, context, email, { code }),
	};
}
