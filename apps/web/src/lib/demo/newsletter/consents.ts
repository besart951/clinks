import type { ConsentImportResult, ConsentInput, ConsentView } from '@clinks/contracts/newsletter';
import { type TableRequest } from '../../data/database.ts';
import type { NewsletterConsents } from '../../data/newsletter/repositories.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { partyEmailMap, recordConsent } from './audience.ts';

export function demoNewsletterConsents(db: TableRequest, context: RequestContext): NewsletterConsents {
	function actorName(actorId: string) {
		const user = db.table('users').find((row) => row.id === actorId);
		return user ? `${user.firstName} ${user.lastName}`.trim() : null;
	}

	return {
		history(partyId: string): Promise<ConsentView[]> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'contacts.read');
				return db
					.table('newsletterConsents')
					.filter((row) => row.tenantId === tenantId && row.partyId === partyId)
					.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
					.map(({ tenantId: _tenant, partyId: _party, campaignId: _campaign, ...entry }) => ({
						...entry,
						email: entry.email ?? '',
					}));
			});
		},

		record(partyId: string, input: ConsentInput): Promise<void> {
			return db.request(() => {
				const { tenantId, actorId } = allowedCaller(context, 'mail.write');
				const party = db.table('parties').find((row) => row.id === partyId && row.tenantId === tenantId);
				if (!party) throw mockError(context, 'not_found', 'error.ws.not_found');
				recordConsent(db, context, party, {
					...input,
					source: 'manual',
					actorName: actorName(actorId),
				});
			}, ['parties', 'newsletterConsents']);
		},

		import(input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
			return db.request(() => {
				const { tenantId, actorId } = allowedCaller(context, 'mail.write');
				const wanted = [...new Set(input.emails.map((email) => email.toLowerCase()))];
				const byEmail = partyEmailMap(db, tenantId);
				const known: string[] = [];
				for (const email of wanted) {
					const party = byEmail.get(email);
					if (!party) continue;
					known.push(email);
					if (party.newsletter !== 'subscribed' || party.newsletterEmail !== email)
						recordConsent(db, context, party, {
							status: 'subscribed',
							source: 'import',
							email,
							note: input.note,
							actorName: actorName(actorId),
						});
				}
				const knownSet = new Set(known);
				return { subscribed: known.length, unknown: wanted.filter((email) => !knownSet.has(email)) };
			}, ['parties', 'newsletterConsents']);
		},
	};
}
