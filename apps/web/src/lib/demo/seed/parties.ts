import type { Address } from '@clinks/domain/address';
import { type ContactPointId, type PartyAddressId, type PartyId, type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { PartyRole } from '@clinks/domain/party-roles';
import { type SeedContext, add, between, id, pick } from './context.ts';
import { seedRoles } from './party-roles.ts';
import { firstNames, insurers, lastNames, places, streets } from './party-samples.ts';

function primaryAddress(context: SeedContext, zip: string, city: string): Address {
	return {
		street: pick(context, streets),
		houseNumber: String(between(context, 1, 80)),
		zip,
		city,
	};
}
function directoryEntry(
	context: SeedContext,
	tenantId: TenantId,
	partyId: PartyId,
	kind: Party['kind'],
	displayName: string,
	notes = '',
): Party {
	return add(context, 'parties', {
		id: partyId,
		tenantId,
		kind,
		displayName,
		language: 'de',
		labels: [],
		notes,
		newsletter: 'none',
		newsletterEmail: null,
		newsletterConsentAt: null,
		reminders: true,
		archived: false,
	});
}

function contactDetails(
	context: SeedContext,
	party: Party,
	roles: readonly PartyRole[],
	email: string,
	phone: string,
	address?: Address,
) {
	const { id: partyId, tenantId } = party;
	const company = party.kind === 'organization';
	function point(channel: 'email' | 'phone', value: string, business: boolean) {
		if (!value) return;
		add(context, 'partyContactPoints', {
			id: id<ContactPointId>(context),
			tenantId,
			partyId,
			channel,
			context: business ? 'business' : 'private',
			employmentId: null,
			value,
			label: '',
			isPrimary: true,
		});
		if (channel === 'email') context.emails.set(partyId, value);
	}
	point('email', email, company || roles.includes('employee'));
	point('phone', phone, company);
	if (address) {
		add(context, 'partyAddresses', {
			id: id<PartyAddressId>(context),
			tenantId,
			partyId,
			context: company ? 'business' : roles.includes('client') ? 'care' : 'private',
			employmentId: null,
			...address,
			country: 'CH',
			extra: '',
			isPrimary: true,
		});
		context.addresses.set(partyId, address);
	}
}
export function createPersonParty(
	context: SeedContext,
	tenantId: TenantId,
	roles: readonly PartyRole[],
	options: {
		firstName?: string;
		lastName?: string;
		email?: string;
		phone?: string;
		birthday?: string | null;
		/** An address made from the name, unless `email` gives one. */
		withEmail?: boolean;
		withAddress?: boolean;
		withInsurer?: boolean;
		notes?: string;
	} = {},
): Party {
	const partyId = id<PartyId>(context);
	const firstName = options.firstName ?? pick(context, firstNames);
	const lastName = options.lastName ?? pick(context, lastNames);
	const email =
		options.email ??
		(options.withEmail
			? `${firstName}.${lastName}`
					.toLowerCase()
					.replace(/[äöü]/g, (letter) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[letter] ?? letter) + '@example.ch'
			: '');
	const phone =
		options.phone ?? `+41 32 ${between(context, 300, 399)} ${between(context, 10, 99)} ${between(context, 10, 99)}`;
	const [zip, city] = pick(context, places);
	const year = between(context, 1932, 1998);
	const birthday =
		options.birthday !== undefined
			? options.birthday
			: `${year}-${String(between(context, 1, 12)).padStart(2, '0')}-${String(between(context, 1, 28)).padStart(2, '0')}`;

	const address = primaryAddress(context, zip, city);
	const party = directoryEntry(context, tenantId, partyId, 'person', `${firstName} ${lastName}`.trim(), options.notes);
	add(context, 'partyPeople', {
		id: partyId,
		tenantId,
		partyId,
		firstName,
		lastName,
		salutation: '',
		title: '',
		birthday,
		gender: '',
	});

	contactDetails(context, party, roles, email, phone, options.withAddress === false ? undefined : address);
	seedRoles(context, party, roles, city);
	if (options.withInsurer) {
		context.insurers.set(partyId, pick(context, insurers));
	}
	return party;
}

export function createOrganizationParty(
	context: SeedContext,
	tenantId: TenantId,
	name: string,
	roles: readonly PartyRole[],
	options: { email?: string; phone?: string } = {},
): Party {
	const partyId = id<PartyId>(context);
	const [zip, city] = pick(context, places);
	const email = options.email ?? `info@${name.toLowerCase().replace(/[^a-z]+/g, '')}.ch`;
	const phone = options.phone ?? `+41 32 ${between(context, 300, 399)} ${between(context, 10, 99)} 00`;

	const address = primaryAddress(context, zip, city);
	const party = directoryEntry(context, tenantId, partyId, 'organization', name);
	add(context, 'partyOrganizations', {
		id: partyId,
		tenantId,
		partyId,
		name,
		legalForm: '',
		uidNumber: '',
		vatNumber: '',
		industry: '',
	});

	contactDetails(context, party, roles, email, phone, address);
	seedRoles(context, party, roles, city);
	return party;
}
