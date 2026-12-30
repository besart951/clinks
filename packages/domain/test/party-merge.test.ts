import { personAggregate } from './support/party.ts';
import { mergePartyTargets } from '../src/documents/documents.ts';
import type { EmployeeFacet } from '../src/contacts/party-facets.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type LabelGroupId, type LabelId, type PartyId, type TenantId } from '../src/shared/ids.ts';
import { newsletterAddress, type PartyAggregate } from '../src/contacts/party-contactable.ts';
import type { PartyLink } from '../src/contacts/party-links.ts';
import { planPartyMerge } from '../src/contacts/party-merge.ts';

const tenantId = newId<TenantId>();
const ts = '2026-11-30T10:00:00.000Z';

const makePersonAggregate = personAggregate.bind(null, tenantId);

describe('planPartyMerge', () => {
	it('uses a general address only for legacy subscriptions without an address', () => {
		const agg = makePersonAggregate(newId(), 'Anna', 'Meier', 'home@example.ch');
		const points = [
			...agg.contactPoints,
			{
				...agg.contactPoints[0],
				id: newId<(typeof agg.contactPoints)[number]['id']>(),
				context: 'business' as const,
				value: 'job@example.ch',
			},
		];
		const party = { ...agg.party, newsletter: 'subscribed' as const };
		assert.equal(newsletterAddress({ ...agg, party, contactPoints: points }), 'job@example.ch');
		assert.equal(
			newsletterAddress({ ...agg, party: { ...party, newsletterEmail: 'home@example.ch' }, contactPoints: points }),
			'home@example.ch',
		);
		assert.equal(
			newsletterAddress({
				...agg,
				party: { ...party, newsletterEmail: 'home@example.ch' },
				contactPoints: points.slice(1),
			}),
			null,
		);
	});
	it('keeps the consent address and timestamp together and gives a withdrawal precedence', () => {
		const keep = makePersonAggregate(newId(), 'Anna', 'Meier', 'work@example.ch');
		const merge = makePersonAggregate(newId(), 'Anna', 'Meier', 'home@example.ch');
		const subscribed = {
			...merge,
			party: {
				...merge.party,
				newsletter: 'subscribed' as const,
				newsletterEmail: 'home@example.ch',
				newsletterConsentAt: ts,
			},
		};
		const merged = planPartyMerge(keep, subscribed);
		assert(merged.ok);
		assert.equal(merged.party.newsletterEmail, 'home@example.ch');
		assert.equal(merged.party.newsletterConsentAt, ts);
		const both = planPartyMerge(
			{
				...keep,
				party: {
					...keep.party,
					newsletter: 'subscribed',
					newsletterEmail: 'work@example.ch',
					newsletterConsentAt: keep.party.createdAt,
				},
			},
			subscribed,
		);
		assert(both.ok);
		assert.equal(both.party.newsletterEmail, 'work@example.ch');
		const withdrawn = planPartyMerge({ ...keep, party: { ...keep.party, newsletter: 'unsubscribed' } }, subscribed);
		assert(withdrawn.ok);
		assert.deepEqual(
			[withdrawn.party.newsletter, withdrawn.party.newsletterEmail, withdrawn.party.newsletterConsentAt],
			['unsubscribed', null, null],
		);
	});

	it('rebinds scoped points and addresses before deduplication, keeping one primary per surviving employment', () => {
		const keep = makePersonAggregate(newId(), 'Anna', 'Meier', 'keep@example.ch');
		const duplicate = makePersonAggregate(newId(), 'Anna', 'Meier', 'other@example.ch');
		const org = newId<PartyId>();
		for (const [index, person] of [keep, duplicate].entries()) {
			const job: PartyAggregate['employments'][number] = {
				...person.party,
				id: newId(),
				personPartyId: person.party.id,
				organizationPartyId: org,
				roleTitle: 'Leitung',
				department: '',
				startDate: null,
				endDate: null,
				isPrimary: true,
			};
			person.employments = [job];
			person.contactPoints = person.contactPoints.map((point) => ({
				...point,
				context: 'business',
				employmentId: job.id,
			}));
			person.addresses = [
				{
					...person.party,
					id: newId(),
					partyId: person.party.id,
					context: 'business',
					employmentId: job.id,
					isPrimary: true,
					street: 'Weg',
					houseNumber: '2',
					city: 'Biel',
					zip: '2500',
					country: 'CH',
					extra: String(index),
				},
			];
		}
		const plan = planPartyMerge(keep, duplicate);
		assert.ok(plan.ok);
		const survivor = keep.employments[0].id;
		assert.equal(plan.employmentReplacements.get(duplicate.employments[0].id), survivor);
		for (const entries of [plan.contactPoints, plan.addresses]) {
			assert.deepEqual(
				entries.map((entry) => [entry.employmentId, entry.isPrimary]),
				[
					[survivor, true],
					[survivor, false],
				],
			);
		}
	});

	it('rejects self-merge and kind mismatch (person vs organization)', () => {
		const idA = newId<PartyId>();
		const idOrg = newId<PartyId>();
		const person = makePersonAggregate(idA, 'Anna', 'Meier', 'anna@example.ch');
		const org: PartyAggregate = {
			party: { ...person.party, id: idOrg, kind: 'organization', displayName: 'Spitex AG' },
			identity: {
				kind: 'organization',
				organization: {
					id: idOrg,
					partyId: idOrg,
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					name: 'Spitex AG',
					legalForm: 'AG',
					uidNumber: '',
					vatNumber: '',
					industry: '',
				},
			},
			roles: [],
			contactPoints: [],
			addresses: [],
			employments: [],
			facets: {},
		};

		assert.deepEqual(planPartyMerge(person, person), { ok: false, reason: 'same_party' });
		assert.deepEqual(planPartyMerge(person, org), { ok: false, reason: 'kind_mismatch' });
	});

	it('merges roles, normalized contact points, facets, single-choice labels, and deduplicates repointed links', () => {
		const keepId = newId<PartyId>();
		const mergeId = newId<PartyId>();
		const insurerId = newId<PartyId>();
		const singleGroupId = newId<LabelGroupId>();
		const labelKeep = newId<LabelId>();
		const labelMerge = newId<LabelId>();

		const keep = makePersonAggregate(keepId, 'Anna', '', 'Anna@Example.ch');
		keep.party.labels = [labelKeep];
		keep.party.notes = 'Hausbesuch vormittags';
		keep.roles = [
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: keepId,
				role: 'client',
				status: 'active',
			},
		];
		keep.facets.client = {
			id: newId(),
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			partyId: keepId,
			status: 'active',
			ahvNumber: '756.1111.2222.33',
			insuranceNumber: '',
			billingMode: null,
			careLevel: 'C',
			klvNote: '',
			region: '',
		};

		const merge = makePersonAggregate(mergeId, 'Anna', 'Meier', 'anna@example.ch');
		merge.party.language = 'de';
		merge.party.labels = [labelMerge];
		merge.party.notes = 'Schlüssel beim Nachbarn';
		merge.roles = [
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: mergeId,
				role: 'client',
				status: 'paused',
			},
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: mergeId,
				role: 'patient',
				status: null,
			},
		];
		merge.contactPoints = [
			...merge.contactPoints,
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: mergeId,
				channel: 'email',
				context: 'private',
				employmentId: null,
				value: 'second@example.ch',
				label: '',
				isPrimary: true,
			},
		];
		merge.facets.client = {
			id: newId(),
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			partyId: mergeId,
			status: 'paused',
			ahvNumber: '',
			insuranceNumber: '998877',
			billingMode: 'tiers_payant',
			careLevel: '',
			klvNote: 'Abklärung liegt vor',
			region: 'Seeland',
		};
		merge.facets.patient = {
			id: newId(),
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			partyId: mergeId,
			ahvNumber: '756.1111.2222.33',
			insuranceNumber: '998877',
			billingMode: 'tiers_garant',
			referralNote: 'Dr. Moser',
		};

		const links: PartyLink[] = [
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: keepId,
				linkedPartyId: insurerId,
				kind: 'insurer',
				role: 'client',
				note: '',
			},
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: mergeId,
				linkedPartyId: insurerId,
				kind: 'insurer',
				role: 'client',
				note: 'duplicate',
			},
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: keepId,
				linkedPartyId: mergeId,
				kind: 'relative',
				role: null,
				note: 'self-after-merge',
			},
		];

		const plan = planPartyMerge(keep, merge, links, {
			groupOf: () => ({ id: singleGroupId, multiple: false }),
		});
		assert.equal(plan.ok, true);
		if (!plan.ok) return;

		assert.equal(plan.party.displayName, 'Anna Meier');
		assert.equal(plan.party.language, 'de');
		assert.deepEqual(plan.party.labels, [labelKeep]);
		assert.equal(plan.roles.map((item) => item.role).join(','), 'client,patient');
		assert.equal(plan.roles.find((item) => item.role === 'client')?.status, 'active');
		assert.equal(plan.contactPoints.length, 2);
		assert.equal(plan.contactPoints.filter((point) => point.isPrimary).length, 1);
		assert.equal(plan.contactPoints.find((point) => point.value === 'Anna@Example.ch')?.isPrimary, true);
		assert.equal(plan.facets.client?.region, 'Seeland');
		assert.equal(plan.facets.client?.status, 'active');
		assert.equal(plan.facets.patient?.referralNote, 'Dr. Moser');
		assert.equal(plan.links.length, 1);
		assert.equal(plan.links[0].linkedPartyId, insurerId);
	});
});

function employee(person: PartyAggregate, fields: Partial<EmployeeFacet>): EmployeeFacet {
	return {
		id: newId(),
		tenantId,
		revision: 1,
		createdAt: ts,
		updatedAt: ts,
		partyId: person.party.id,
		userId: null,
		employeeNumber: '',
		jobTitle: '',
		department: '',
		weeklyTargetMinutes: null,
		active: true,
		...fields,
	};
}

it('fills missing provider identifiers and preserves values on the retained employee', () => {
	const keep = makePersonAggregate(newId(), 'Lea', 'Muster', 'lea@example.ch');
	const merge = makePersonAggregate(newId(), 'Lea', 'Muster', 'work@example.ch');
	keep.facets.employee = employee(keep, { gln: '7601000000019', zsr: ' ' });
	merge.facets.employee = employee(merge, { gln: '7601000000002', zsr: 'D654321' });
	const result = planPartyMerge(keep, merge);
	assert.ok(result.ok);
	assert.equal(result.facets.employee?.gln, '7601000000019');
	assert.equal(result.facets.employee?.zsr, 'D654321');
	assert.equal(keep.facets.employee.zsr, ' ');
});

it('does not merge two distinct staff logins', () => {
	const keep = makePersonAggregate(newId(), 'Lea', 'Muster', 'lea@example.ch');
	const merge = makePersonAggregate(newId(), 'Lea', 'Muster', 'work@example.ch');
	keep.facets.employee = employee(keep, { userId: newId() });
	merge.facets.employee = employee(merge, { userId: newId() });
	assert.deepEqual(planPartyMerge(keep, merge), { ok: false, reason: 'different_employees' });
});

it('keeps the first document attachment for each target after a party merge', () => {
	const keep = newId<PartyId>(),
		merge = newId<PartyId>();
	const task = { kind: 'task' as const, id: newId<import('../src/shared/ids.ts').TaskId>() };
	assert.deepEqual(
		mergePartyTargets([{ kind: 'party', id: merge }, task, { kind: 'party', id: keep }, task], keep, merge),
		[{ kind: 'party', id: keep }, task],
	);
});
