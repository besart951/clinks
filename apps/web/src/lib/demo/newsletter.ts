import type {
	AudienceView,
	ConfirmedView,
	ConsentImportResult,
	ConsentInput,
	ConsentView,
	NewsletterFormInput,
	NewsletterFormView,
	PublicFormView,
	SignUpInput,
	UnsubscribeView,
} from '@clinks/contracts/newsletter';
import { consentAddress, newsletterAddress } from '@clinks/domain/party-contactable';
import { campaignChecks, mayApprove } from '@clinks/domain/campaigns';
import {
	newId,
	type CampaignId,
	type ContactPointId,
	type LabelId,
	type PartyId,
	type UserId,
} from '@clinks/domain/ids';
import { matchesLabels, uniteLabels } from '@clinks/domain/contact-labels';
import type { Party, PersonProfile } from '@clinks/domain/party';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import { roleGrants } from '@clinks/domain/permissions';
import type { Campaign, CampaignStatus } from '@clinks/domain/mail';
import { stamp, type MockNewsletterConsent, type WorkspaceCache } from '../data/database.ts';
import { type RequestContext } from '../data/repository.ts';
import { allowedCaller, mockError } from './repository.ts';
import { appendAudit } from '../data/repository.ts';

type ConsentEntry = Pick<MockNewsletterConsent, 'status' | 'source'> &
	Partial<Pick<MockNewsletterConsent, 'email' | 'consentText' | 'note' | 'actorName' | 'campaignId'>>;

/** The most recent decision about this address applies across this workspace. */
function suppressed(db: WorkspaceCache, tenantId: string, email: string) {
	return (
		db.table('newsletterConsents').findLast((row) => row.tenantId === tenantId && row.email === email)?.status ===
		'unsubscribed'
	);
}

function recordConsent(db: WorkspaceCache, context: RequestContext, party: Party, entry: ConsentEntry) {
	const points = db
		.table('partyContactPoints')
		.filter((p) => p.tenantId === party.tenantId && p.partyId === party.id && p.channel === 'email');
	const email = consentAddress(
		points.map((p) => p.value),
		party.newsletterEmail,
		entry,
	);
	if (!email) throw mockError(context, 'validation', 'error.ws.newsletter_address_required');
	const withdrawing = entry.status === 'unsubscribed';
	const now = new Date().toISOString();
	if (!withdrawing || party.newsletter !== 'subscribed' || !party.newsletterEmail || party.newsletterEmail === email) {
		party.newsletter = entry.status;
		party.newsletterEmail = withdrawing ? null : email;
		party.newsletterConsentAt = withdrawing ? null : now;
		party.revision += 1;
		party.updatedAt = now;
	}
	db.table('newsletterConsents').push({
		id: newId(),
		tenantId: party.tenantId,
		partyId: party.id,
		consentText: '',
		note: '',
		actorName: null,
		campaignId: null,
		createdAt: now,
		...entry,
		email,
	});
}

function partyEmailMap(db: WorkspaceCache, tenantId: string): Map<string, Party> {
	const byParty = new Map(
		db
			.table('parties')
			.filter((row) => row.tenantId === tenantId)
			.map((row) => [row.id, row]),
	);
	const byEmail = new Map<string, Party>();
	const emails = db
		.table('partyContactPoints')
		.filter((row) => row.tenantId === tenantId && row.channel === 'email' && row.value.trim() !== '')
		.sort(
			(left, right) =>
				Number(right.isPrimary) - Number(left.isPrimary) ||
				left.createdAt.localeCompare(right.createdAt) ||
				left.id.localeCompare(right.id),
		);
	for (const point of emails) {
		const party = byParty.get(point.partyId);
		const key = point.value.trim().toLowerCase();
		if (party && !byEmail.has(key)) byEmail.set(key, party);
	}
	return byEmail;
}

/** Resolve the same destination for audience, review and dispatch. */
function subscribedWithLabels(db: WorkspaceCache, tenantId: string, labels: readonly LabelId[], reachable = true) {
	const groupOf = (id: LabelId) => db.table('labels').find((row) => row.id === id)?.groupId;
	const points = Map.groupBy(
		db.table('partyContactPoints').filter((row) => row.tenantId === tenantId),
		(row) => row.partyId,
	);
	const jobs = Map.groupBy(
		db.table('partyEmployments').filter((row) => row.tenantId === tenantId),
		(row) => row.personPartyId,
	);
	return db.table('parties').filter((party) => {
		if (party.tenantId !== tenantId || !labels.length || !matchesLabels(party.labels, labels, groupOf)) return false;
		const email = newsletterAddress({
			party,
			contactPoints: points.get(party.id) ?? [],
			employments: jobs.get(party.id) ?? [],
			addresses: [],
		});
		return email && (!reachable || !suppressed(db, tenantId, email));
	});
}

/** The group of an option, for `uniteLabels`. */
function groupOf(db: WorkspaceCache, id: LabelId) {
	const option = db.table('labels').find((row) => row.id === id);
	return option && db.table('labelGroups').find((group) => group.id === option.groupId);
}

/** Sign-up forms in Settings › E-Mail and their public side, with double opt-in (apps/api newsletter-signup.ts). */
export class MockNewsletterForms {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;
	/** The demo has no mailbox: the confirmation link of the last sign-up is shown on the page instead. */
	lastConfirmToken: string | null = null;

	constructor(db: WorkspaceCache, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	list(): Promise<NewsletterFormView[]> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'settings.manage');
			return this.#db
				.table('newsletterForms')
				.filter((row) => row.tenantId === tenantId)
				.map(({ tenantId: _tenant, ...form }) => form);
		});
	}

	save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'settings.manage');
			const forms = this.#db.table('newsletterForms');
			let form = forms.find((row) => row.id === id && row.tenantId === tenantId);
			if (id && !form) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
			// Labels of the catalog for all contacts only, at most one per single-choice group, as the server checks.
			const singleGroups = new Set<string>();
			for (const label of new Set(input.labels)) {
				const option = this.#db.table('labels').find((row) => row.id === label && row.tenantId === tenantId);
				const group = option && groupOf(this.#db, option.id);
				if (!option || !group || option.archived || group.archived)
					throw mockError(this.#context, 'validation', 'error.ws.label_unknown');
				if (group.role !== null) throw mockError(this.#context, 'validation', 'error.ws.label_role');
				if (!group.multiple) {
					if (singleGroups.has(group.id)) throw mockError(this.#context, 'validation', 'error.ws.label_single');
					singleGroups.add(group.id);
				}
			}
			if (form) Object.assign(form, input);
			else {
				form = { ...input, id: newId(), tenantId, token: `${tenantId.slice(-8)}-${randomPart(12)}` };
				forms.push(form);
			}
			const { tenantId: _tenant, ...view } = form;
			return view;
		}, ['newsletterForms']);
	}

	remove(id: string): Promise<void> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'settings.manage');
			const forms = this.#db.table('newsletterForms');
			const index = forms.findIndex((row) => row.id === id && row.tenantId === tenantId);
			if (index < 0) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
			forms.splice(index, 1);
		}, ['newsletterForms']);
	}

	form(token: string): Promise<PublicFormView> {
		return this.#db.request(() => {
			const form = this.#form(token);
			const tenant = this.#db.table('tenants').find((row) => row.id === form.tenantId)!;
			return { tenantName: tenant.name, title: form.title, intro: form.intro, consentText: form.consentText };
		});
	}

	/** Resolves with the confirmation link's token, which the demo shows on the page: no mail leaves the browser. */
	signUp(token: string, input: SignUpInput): Promise<string | null> {
		return this.#db.request(() => {
			if (input.website) return this.lastConfirmToken;
			const form = this.#form(token);
			this.lastConfirmToken = randomPart(32);
			this.#db.table('newsletterRequests').push({
				id: newId(),
				tenantId: form.tenantId,
				formId: form.id,
				firstName: input.firstName,
				lastName: input.lastName,
				email: input.email.toLowerCase(),
				token: this.lastConfirmToken,
				createdAt: new Date().toISOString(),
			});
			return this.lastConfirmToken;
		}, ['newsletterRequests']);
	}

	confirm(token: string): Promise<ConfirmedView> {
		return this.#db.request(() => {
			const requests = this.#db.table('newsletterRequests');
			const index = requests.findIndex((row) => row.token === token);
			const request = requests[index];
			const form = request && this.#db.table('newsletterForms').find((row) => row.id === request.formId);
			// Match the seven-day newsletter_optin lifetime in the API.
			const expiresAt = request ? Date.parse(request.createdAt) + 7 * 86_400_000 : 0;
			if (!request || !form || !Number.isFinite(expiresAt) || expiresAt <= Date.now())
				throw mockError(this.#context, 'not_found', 'error.ws.newsletter_link_invalid');
			requests.splice(index, 1);
			const byEmail = partyEmailMap(this.#db, request.tenantId);
			let party = byEmail.get(request.email.toLowerCase());
			if (party) party.labels = uniteLabels([form.labels as LabelId[], party.labels], (id) => groupOf(this.#db, id));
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
				this.#db.table('parties').push(party);
				this.#db.table('partyPeople').push(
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
				this.#db.table('partyContactPoints').push(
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
			recordConsent(this.#db, this.#context, party, {
				status: 'subscribed',
				source: 'form',
				email: request.email,
				consentText: form.consentText,
			});
			return { tenantName: this.#db.table('tenants').find((row) => row.id === request.tenantId)!.name };
		}, ['newsletterRequests', 'parties', 'partyPeople', 'partyContactPoints', 'newsletterConsents']);
	}

	#form(token: string) {
		const form = this.#db.table('newsletterForms').find((row) => row.token === token && row.active);
		if (!form) throw mockError(this.#context, 'not_found', 'error.ws.newsletter_form_unknown');
		return form;
	}
}

/** Consent on the contact page and by import, and the unsubscribe page (apps/api newsletter-consents.ts). */
export class MockNewsletterConsents {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;

	constructor(db: WorkspaceCache, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	history(partyId: string): Promise<ConsentView[]> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'contacts.read');
			return this.#db
				.table('newsletterConsents')
				.filter((row) => row.tenantId === tenantId && row.partyId === partyId)
				.sort((left, right) => right.createdAt.localeCompare(left.createdAt))
				.map(({ tenantId: _tenant, partyId: _party, campaignId: _campaign, ...entry }) => ({
					...entry,
					email: entry.email ?? '',
				}));
		});
	}

	record(partyId: string, input: ConsentInput): Promise<void> {
		return this.#db.request(() => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'mail.write');
			const party = this.#db.table('parties').find((row) => row.id === partyId && row.tenantId === tenantId);
			if (!party) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
			recordConsent(this.#db, this.#context, party, {
				...input,
				source: 'manual',
				actorName: this.#actorName(actorId),
			});
		}, ['parties', 'newsletterConsents']);
	}

	import(input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
		return this.#db.request(() => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'mail.write');
			const wanted = [...new Set(input.emails.map((email) => email.toLowerCase()))];
			const byEmail = partyEmailMap(this.#db, tenantId);
			const known: string[] = [];
			for (const email of wanted) {
				const party = byEmail.get(email);
				if (!party) continue;
				known.push(email);
				if (party.newsletter !== 'subscribed' || party.newsletterEmail !== email)
					recordConsent(this.#db, this.#context, party, {
						status: 'subscribed',
						source: 'import',
						email,
						note: input.note,
						actorName: this.#actorName(actorId),
					});
			}
			const knownSet = new Set(known);
			return { subscribed: known.length, unknown: wanted.filter((email) => !knownSet.has(email)) };
		}, ['parties', 'newsletterConsents']);
	}

	unsubscribeView(token: string): Promise<UnsubscribeView> {
		return this.#db.request(() => {
			const { party, email } = this.#target(token);
			const tenant = this.#db.table('tenants').find((row) => row.id === party.tenantId)!;
			return { tenantName: tenant.name, done: suppressed(this.#db, party.tenantId, email) };
		});
	}

	unsubscribe(token: string): Promise<void> {
		return this.#db.request(() => {
			const { party, email, campaignId } = this.#target(token);
			if (suppressed(this.#db, party.tenantId, email)) return;
			recordConsent(this.#db, this.#context, party, {
				status: 'unsubscribed',
				source: 'unsubscribe_link',
				email,
				campaignId,
			});
			const campaign = this.#db.table('campaigns').find((row) => row.id === campaignId);
			if (campaign) campaign.stats = { ...campaign.stats, unsubscribes: campaign.stats.unsubscribes + 1 };
		}, ['parties', 'newsletterConsents', 'campaigns']);
	}

	/** The demo keeps no reason; the API logs it. */
	reason(token: string, _reason: string): Promise<void> {
		return this.#db.request(() => void this.#target(token));
	}

	/** The demo's links carry the party and campaign as they are; the API's are signed. */
	#target(token: string) {
		const [original, campaignId, encoded] = token.split('.');
		let id = original;
		const seen = new Set<string>();
		while (!seen.has(id)) {
			seen.add(id);
			const merged = this.#db.table('audit').find((row) => row.action === 'party.merged' && row.mergedId === id);
			if (!merged) break;
			id = merged.target.id;
		}
		const party = this.#db.table('parties').find((row) => row.id === id);
		let email: string | null = null;
		try {
			if (encoded) email = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
		} catch {
			/* Invalid demo token. */
		}
		if (!party || !email) throw mockError(this.#context, 'not_found', 'error.ws.newsletter_link_invalid');
		return { party, email, campaignId: campaignId && campaignId !== 'x' ? campaignId : null };
	}

	#actorName(actorId: string) {
		const user = this.#db.table('users').find((row) => row.id === actorId);
		return user ? `${user.firstName} ${user.lastName}`.trim() : null;
	}
}

/** The demo's unsubscribe link for one recipient of a campaign, to try the page. */
export function demoUnsubscribeToken(partyId: string, campaignId: string | null, email: string) {
	return `${partyId}.${campaignId ?? 'x'}.${btoa(email).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
}

/** The campaign workflow (apps/api services/campaigns.ts); the demo «sends» at once when a campaign is due. */
export class MockCampaignWorkflow {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;

	constructor(db: WorkspaceCache, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	audience(id: CampaignId): Promise<AudienceView> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'mail.read');
			const campaign = this.#campaign(id, tenantId);
			const count = subscribedWithLabels(this.#db, tenantId, campaign.audienceLabels).length;
			return {
				count,
				suppressed: subscribedWithLabels(this.#db, tenantId, campaign.audienceLabels, false).length - count,
			};
		});
	}

	review(id: CampaignId) {
		return this.#step(id, ['draft'], 'review', (campaign, tenantId, actorId) => {
			const reached = subscribedWithLabels(this.#db, tenantId, campaign.audienceLabels).length;
			if (campaignChecks(campaign, reached).some((check) => check.level === 'error'))
				throw mockError(this.#context, 'validation', 'error.ws.campaign_not_ready');
			return { submittedBy: actorId };
		});
	}

	withdraw(id: CampaignId) {
		return this.#step(id, ['review', 'approved', 'scheduled'], 'draft', () => ({
			approvedBy: null,
			scheduledAt: null,
			submittedBy: null,
		}));
	}

	approve(id: CampaignId) {
		return this.#step(id, ['review'], 'approved', (campaign, tenantId, actorId) => {
			if (!mayApprove(campaign, actorId, this.#writers(tenantId)))
				throw mockError(this.#context, 'forbidden', 'error.ws.campaign_second_person');
			return { approvedBy: actorId };
		});
	}

	schedule(id: CampaignId, at: string | null) {
		return this.#step(id, ['approved'], 'scheduled', (campaign, tenantId) => {
			if (at && new Date(at).getTime() < Date.now() - 60_000)
				throw mockError(this.#context, 'validation', 'error.ws.campaign_in_past');
			if (at) return { scheduledAt: at };
			// «Jetzt senden»: nothing leaves the browser; the numbers are what the server would count.
			const recipients = subscribedWithLabels(this.#db, tenantId, campaign.audienceLabels).length;
			const now = new Date().toISOString();
			return {
				status: 'sent' as const,
				scheduledAt: now,
				sentAt: now,
				stats: { recipients, sent: recipients, bounced: 0, unsubscribes: 0 },
			};
		});
	}

	step(id: CampaignId, step: 'review' | 'withdraw' | 'approve' | 'test'): Promise<void> {
		return this[step](id).then(() => undefined);
	}

	/** The demo has no outbox: the test copy is not sent anywhere. */
	test(id: CampaignId): Promise<void> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'mail.write');
			this.#campaign(id, tenantId);
		});
	}

	#step(
		id: CampaignId,
		from: CampaignStatus[],
		to: CampaignStatus,
		change: (campaign: Campaign, tenantId: string, actorId: UserId) => Partial<Campaign>,
	): Promise<void> {
		return this.#db.request(() => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'mail.write');
			const campaign = this.#campaign(id, tenantId);
			if (!from.includes(campaign.status)) throw mockError(this.#context, 'conflict', 'error.ws.campaign_wrong_step');
			Object.assign(campaign, { status: to }, change(campaign, tenantId, actorId), {
				revision: campaign.revision + 1,
				updatedAt: new Date().toISOString(),
			});
			appendAudit(this.#db, {
				tenantId: campaign.tenantId,
				actorId,
				action: 'campaign.updated',
				target: { kind: 'campaign', id: campaign.id, label: campaign.name },
			});
		}, ['campaigns', 'audit']);
	}

	#campaign(id: CampaignId, tenantId: string) {
		const campaign = this.#db.table('campaigns').find((row) => row.id === id && row.tenantId === tenantId);
		if (!campaign) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
		return campaign;
	}

	/** Active members whose role may write mail. */
	#writers(tenantId: string) {
		return this.#db
			.table('memberships')
			.filter((row) => row.tenantId === tenantId && row.status === 'active')
			.filter((row) => roleGrants(this.#db.table('roles').find((role) => role.id === row.roleId) ?? null, 'mail.write'))
			.length;
	}
}

function randomPart(length: number) {
	const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
	const bytes = crypto.getRandomValues(new Uint8Array(length));
	return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}
