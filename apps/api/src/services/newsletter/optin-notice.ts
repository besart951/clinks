import type { SignUpInput } from '@clinks/contracts/newsletter';
import { type Tx } from '@clinks/db/scope';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import { defaultSender } from '../mail/senders.ts';
import { enqueueMail } from '../mail/outbox.ts';

export async function sendOptIn(
	tx: Tx,
	tenantId: string,
	input: Pick<SignUpInput, 'email' | 'firstName'>,
	link: string,
) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'locale'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const locale = pickLocale(tenant.locale);
	const params = {
		tenant: tenant.name,
		name: input.firstName,
		link,
	};
	await enqueueMail(tx, tenantId, {
		kind: 'optin',
		to: input.email,
		subject: translate(locale, 'mail.newsletter.optin_subject', params),
		content: {
			blocks: blocksFromText(
				translate(locale, 'mail.newsletter.optin_body', params),
				translate(locale, 'mail.newsletter.optin_button'),
			),
		},
		sender: await defaultSender(tx, 'newsletter'),
	});
}
