import { domainKeys } from '../adapters/mail/dkim.ts';
import { mailSettings } from '../services/mail/settings.ts';
import type { Services } from '../services/context.ts';
import { MailComposeService } from '../services/mail/compose.ts';
import { NewsletterForms } from '../services/newsletter/forms.ts';
import { NewsletterSignUp } from '../services/newsletter/signup.ts';
import { NewsletterConsents } from '../services/newsletter/consents.ts';
import { Campaigns } from '../services/newsletter/campaigns.ts';
import { Unsubscribe } from '../services/newsletter/unsubscribe.ts';
import { AppointmentMailService } from '../services/appointments/settings.ts';
import { MailExport } from '../services/mail/export.ts';

export function mailServices(services: Services) {
	return {
		mailSettings: mailSettings(
			services,
			domainKeys((value, context) => services.secrets.seal(value, context)),
		),
		mailCompose: new MailComposeService(services),
		newsletterForms: new NewsletterForms(services),
		newsletterSignUp: new NewsletterSignUp(services),
		newsletterConsents: new NewsletterConsents(services),
		campaigns: new Campaigns(services),
		unsubscribe: new Unsubscribe(services),
		appointmentMail: new AppointmentMailService(services),
		mailExport: new MailExport(services),
	};
}
