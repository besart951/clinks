import { consentAddress } from '@clinks/domain/party-contactable';
import { newId, type LabelId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import { type MockNewsletterConsent, type TableReader } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';

type ConsentEntry = Pick<MockNewsletterConsent, 'status' | 'source'> &
	Partial<Pick<MockNewsletterConsent, 'email' | 'consentText' | 'note' | 'actorName' | 'campaignId'>>;

/** The most recent decision about this address applies across this workspace. */
export function suppressed(db: TableReader, tenantId: string, email: string) {
	return (
		db.table('newsletterConsents').findLast((row) => row.tenantId === tenantId && row.email === email)?.status ===
		'unsubscribed'
	);
}

export function recordConsent(
	db: TableReader,
	context: Pick<RequestContext, 'localize'>,
	party: Party,
	entry: ConsentEntry,
) {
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

export function partyEmailMap(db: TableReader, tenantId: string): Map<string, Party> {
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

/** The group of an option, for `uniteLabels`. */
export function groupOf(db: TableReader, id: LabelId) {
	const option = db.table('labels').find((row) => row.id === id);
	return option && db.table('labelGroups').find((group) => group.id === option.groupId);
}
