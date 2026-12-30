import { translate } from '../../i18n.ts';
import type { Caller, Services } from '../context.ts';

export async function sendVerification(
	mailer: Pick<Services['mailer'], 'send'>,
	email: string,
	locale: Caller['locale'],
	{ id, code }: { id: string; code: string },
) {
	await mailer.send({
		to: email,
		subject: translate(locale, 'mail.verify_email.subject'),
		text: translate(locale, 'mail.verify_email.body', { code }),
	});
	return id;
}
