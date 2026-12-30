import nodemailer from 'nodemailer';
import { resolveTxt } from 'node:dns/promises';
import { smtpTls } from './urls.ts';
import { attempt } from './probes.ts';
import type { Check } from './result.ts';
import type { Settings } from './env.ts';

export const mailGroup = 'E-Mail';
async function verify(address: string) {
	const transport = nodemailer.createTransport(address);
	try {
		return (await transport.verify()) === true;
	} finally {
		transport.close();
	}
}
export async function checkMail(checks: Check[], api: Settings) {
	const { SMTP_URL: primary, SMTP_RELAY_URL: relay } = api;
	if (primary && smtpTls(primary))
		await attempt(
			checks,
			mailGroup,
			'SMTP-Server nimmt die Anmeldung an',
			() => verify(primary),
			'SMTP_URL (Benutzer, Passwort, Port und TLS-Modus) prüfen.',
		);

	if (relay && smtpTls(relay)) {
		const include = api.MAIL_SPF_INCLUDE ?? '_spf.clinks.ch';
		await attempt(
			checks,
			mailGroup,
			'Relay für eigene Absender-Domains nimmt die Anmeldung an',
			() => verify(relay),
			'SMTP_RELAY_URL des Versanddienstes prüfen (Benutzer, Passwort, Port).',
		);
		await attempt(
			checks,
			mailGroup,
			'SPF-Sammeleintrag für den Relay-Versand ist veröffentlicht',
			async () => (await resolveTxt(include)).some((parts) => parts.join('').startsWith('v=spf1')),
			'TXT-Eintrag mit «v=spf1 include:<SPF des Versanddienstes> ~all» anlegen; Kundendomains verweisen darauf.',
		);
	}
}
