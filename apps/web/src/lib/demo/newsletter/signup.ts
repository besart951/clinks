import type { ConfirmedView, PublicFormView, SignUpInput } from '@clinks/contracts/newsletter';
import { uniteLabels } from '@clinks/domain/contact-labels';
import { newId, type ContactPointId, type LabelId, type PartyId } from '@clinks/domain/ids';
import type { Party, PersonProfile } from '@clinks/domain/party';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import { stamp, type TableRequest } from '../../data/database.ts';
import type { NewsletterSignup } from '../../data/newsletter/repositories.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { groupOf, partyEmailMap, recordConsent } from './audience.ts';
import { randomPart } from './tokens.ts';

export function demoNewsletterSignup(db: TableRequest, context: Pick<RequestContext, 'localize'>): NewsletterSignup {
	function findForm(token: string) {
		const form = db.table('newsletterForms').find((row) => row.token === token && row.active);
		if (!form) throw mockError(context, 'not_found', 'error.ws.newsletter_form_unknown');
		return form;
	}

	return {
		form(token: string): Promise<PublicFormView> {
			return db.request(() => {
				const form = findForm(token);
				const tenant = db.table('tenants').find((row) => row.id === form.tenantId)!;
				return { tenantName: tenant.name, title: form.title, intro: form.intro, consentText: form.consentText };
			});
		},

		/** Resolves with the confirmation link's token, which the demo shows on the page: no mail leaves the browser. */
		signUp(token: string, input: SignUpInput): Promise<string | null> {
			return db.request(() => {
				if (input.website) return null;
				const form = findForm(token);
				const confirmation = randomPart(32);
				db.table('newsletterRequests').push({
					id: newId(),
					tenantId: form.tenantId,
					formId: form.id,
					consentText: form.consentText,
					firstName: input.firstName,
					lastName: input.lastName,
					email: input.email.toLowerCase(),
					token: confirmation,
					createdAt: new Date().toISOString(),
				});
				return confirmation;
			}, ['newsletterRequests']);
		},

		confirm(token: string): Promise<ConfirmedView> {
			return db.request(() => {
				const requests = db.table('newsletterRequests');
				const index = requests.findIndex((row) => row.token === token);
				const request = requests[index];
				const form =
					request &&
					db.table('newsletterForms').find((row) => row.id === request.formId && row.tenantId === request.tenantId);
				// Match the seven-day newsletter_optin lifetime in the API.
				const expiresAt = request ? Date.parse(request.createdAt) + 7 * 86_400_000 : 0;
				if (!request || !form || !Number.isFinite(expiresAt) || expiresAt <= Date.now())
					throw mockError(context, 'not_found', 'error.ws.newsletter_link_invalid');
				requests.splice(index, 1);
				const byEmail = partyEmailMap(db, request.tenantId);
				let party = byEmail.get(request.email.toLowerCase());
				if (party) party.labels = uniteLabels([form.labels as LabelId[], party.labels], (id) => groupOf(db, id));
				else {
					const partyId = newId<PartyId>();
					party = stamp<Party>({
						id: partyId,
						tenantId: request.tenantId,
						kind: 'person',
						displayName: `${request.firstName} ${request.lastName}`.trim(),
						language: null,
						labels: [...form.labels] as LabelId[],
						notes: '',
						newsletter: 'pending',
						newsletterConsentAt: null,
						reminders: true,
						archived: false,
					});
					db.table('parties').push(party);
					db.table('partyPeople').push(
						stamp<PersonProfile>({
							id: partyId,
							tenantId: request.tenantId,
							partyId,
							firstName: request.firstName,
							lastName: request.lastName,
							salutation: '',
							title: '',
							birthday: null,
							gender: '',
						}),
					);
					db.table('partyContactPoints').push(
						stamp<PartyContactPoint>({
							id: newId<ContactPointId>(),
							tenantId: request.tenantId,
							partyId,
							channel: 'email',
							context: 'private',
							employmentId: null,
							value: request.email,
							label: '',
							isPrimary: true,
						}),
					);
				}
				recordConsent(db, context, party, {
					status: 'subscribed',
					source: 'form',
					email: request.email,
					consentText: request.consentText ?? form.consentText,
				});
				return { tenantName: db.table('tenants').find((row) => row.id === request.tenantId)!.name };
			}, ['newsletterRequests', 'parties', 'partyPeople', 'partyContactPoints', 'newsletterConsents']);
		},
	};
}
