import nodemailer from 'nodemailer';
import { addressOf, type Mailer } from '../../services/ports/mail.ts';
/** SMTP: Mailpit locally, Infomaniak's mail service in production. */
export function smtpMailer(url: string, from: string): Mailer {
	const transport = nodemailer.createTransport(url);
	return {
		async send({ fromName, from: own, attachments, returnPath, ...message }) {
			await transport.sendMail({
				...message,
				envelope: returnPath ? { from: returnPath, to: message.to } : undefined,
				from: own ?? (fromName ? { name: fromName, address: addressOf(from) } : from),
				attachments: attachments?.map((file) => ({ ...file, content: Buffer.from(file.content) })),
			});
		},
	};
}
