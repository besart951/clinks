import type { ClientStatus } from '@clinks/domain/client-status';
import type { LabelColor } from '@clinks/domain/contact-labels';
import type { ContactLanguage, NewsletterStatus } from '@clinks/domain/contacts';
import type { PartyKind } from '@clinks/domain/party';
import type { AddressContext } from '@clinks/domain/party-addresses';
import type { ContactPointChannel, ContactPointContext } from '@clinks/domain/party-contact-points';
import type { BillingMode } from '@clinks/domain/party-facets';
import type { PartyLinkKind } from '@clinks/domain/party-links';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { ColumnType } from 'kysely';
import type { Defaulted, Json, SyncedRow } from './columns.ts';

export interface PartiesTables {
	contact_label_groups: SyncedRow & {
		name: string;
		multiple: Defaulted<boolean>;
		role: PartyRole | null;
		position: Defaulted<number>;
		archived: Defaulted<boolean>;
	};
	contact_labels: SyncedRow & {
		groupId: string;
		name: string;
		color: Defaulted<LabelColor>;
		role: Defaulted<PartyRole | null>;
		position: Defaulted<number>;
		archived: Defaulted<boolean>;
	};
	parties: SyncedRow & {
		kind: PartyKind;
		displayName: Defaulted<string>;
		language: ContactLanguage | null;
		notes: Defaulted<string>;
		labels: Json<string[], undefined>;
		newsletter: Defaulted<NewsletterStatus>;
		newsletterEmail: string | null;
		newsletterConsentAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
		reminders: Defaulted<boolean>;
		archived: Defaulted<boolean>;
	};
	party_people: SyncedRow & {
		partyId: string;
		kind: Defaulted<'person'>;
		firstName: Defaulted<string>;
		lastName: Defaulted<string>;
		salutation: Defaulted<string>;
		title: Defaulted<string>;
		birthday: string | null;
		gender: Defaulted<string>;
	};
	party_organizations: SyncedRow & {
		partyId: string;
		kind: Defaulted<'organization'>;
		name: Defaulted<string>;
		legalForm: Defaulted<string>;
		uidNumber: Defaulted<string>;
		vatNumber: Defaulted<string>;
		industry: Defaulted<string>;
	};
	party_employments: SyncedRow & {
		personPartyId: string;
		organizationPartyId: string;
		roleTitle: Defaulted<string>;
		department: Defaulted<string>;
		startDate: string | null;
		endDate: string | null;
		isPrimary: Defaulted<boolean>;
	};
	party_contact_points: SyncedRow & {
		partyId: string;
		channel: ContactPointChannel;
		context: ContactPointContext;
		employmentId: string | null;
		value: Defaulted<string>;
		label: Defaulted<string>;
		isPrimary: Defaulted<boolean>;
	};
	party_addresses: SyncedRow & {
		partyId: string;
		context: AddressContext;
		employmentId: string | null;
		street: Defaulted<string>;
		houseNumber: Defaulted<string>;
		zip: Defaulted<string>;
		city: Defaulted<string>;
		country: Defaulted<string>;
		extra: Defaulted<string>;
		label: Defaulted<string>;
		isPrimary: Defaulted<boolean>;
	};
	party_roles: SyncedRow & {
		partyId: string;
		role: PartyRole;
		status: Defaulted<ClientStatus | null>;
	};
	client_facets: SyncedRow & {
		partyId: string;
		status: Defaulted<ClientStatus>;
		ahvNumber: Defaulted<string>;
		insuranceNumber: Defaulted<string>;
		billingMode: BillingMode | null;
		careLevel: Defaulted<string>;
		klvNote: Defaulted<string>;
		region: Defaulted<string>;
	};
	patient_facets: SyncedRow & {
		partyId: string;
		ahvNumber: Defaulted<string>;
		insuranceNumber: Defaulted<string>;
		billingMode: BillingMode | null;
		referralNote: Defaulted<string>;
	};
	employee_facets: SyncedRow & {
		partyId: string;
		userId: string | null;
		employeeNumber: Defaulted<string>;
		jobTitle: Defaulted<string>;
		department: Defaulted<string>;
		weeklyTargetMinutes: number | null;
		active: Defaulted<boolean>;
		gln: Defaulted<string>;
		zsr: Defaulted<string>;
	};
	finance_facets: SyncedRow & {
		partyId: string;
		debtorNumber: Defaulted<string>;
		creditorNumber: Defaulted<string>;
		iban: Defaulted<string>;
		paymentTermDays: number | null;
		vatNumber: Defaulted<string>;
		billingMode: BillingMode | null;
	};
	referrer_facets: SyncedRow & {
		partyId: string;
		glnNumber: Defaulted<string>;
		zsrNumber: Defaulted<string>;
		specialty: Defaulted<string>;
		institution: Defaulted<string>;
	};
	party_links: SyncedRow & {
		insurerOrganizationId: ColumnType<string | null, never, never>;
		partyId: string;
		linkedPartyId: string;
		kind: PartyLinkKind;
		role: PartyRole | null;
		note: Defaulted<string>;
	};
}
