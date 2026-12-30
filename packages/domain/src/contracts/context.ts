import type { Address } from '../shared/address.ts';
import { bestPhone, toContactable, type PartyAggregate } from '../contacts/party-contactable.ts';
import type { ContractScope, ContractDocument } from './model.ts';
import { resolveContractPlaceholders, type ContractPlaceholderContext, type ContractTerms } from './text.ts';

type ContractContext = {
	tenant: {
		name: string;
		address: Address;
		vatNumber: string;
		locale: string;
		invoiceSettings: { replyTo?: string | null };
	};
	scope: ContractScope;
	aggregate: PartyAggregate;
	issuer?: { firstName: string; lastName: string } | null;
	insurerName?: string;
	senderAddress?: string;
	now: Date;
};

const addressLine = (a: Address) =>
	[[a.street, a.houseNumber].filter(Boolean).join(' '), [a.zip, a.city].filter(Boolean).join(' ')]
		.filter(Boolean)
		.join(', ');

/** Project the permitted placeholders before recording the immutable document. */
export function contractValues({ tenant, scope, aggregate, issuer, insurerName, senderAddress, now }: ContractContext) {
	const person = aggregate.identity.kind === 'person' ? aggregate.identity.person : null;
	const clinical = scope === 'physio' || scope === 'spitex';
	const contact = toContactable(aggregate, clinical ? 'care' : scope === 'finance' ? 'billing' : 'general');
	const health = scope === 'physio' ? aggregate.facets.patient : scope === 'spitex' ? aggregate.facets.client : null;
	const values: ContractPlaceholderContext = {
		'practice.name': tenant.name,
		'practice.address': addressLine(tenant.address),
		'practice.uid': tenant.vatNumber,
		'practice.email': senderAddress ?? tenant.invoiceSettings.replyTo ?? '',
		'party.firstName': person?.firstName ?? '',
		'party.lastName': person?.lastName ?? contact.displayName,
		'party.salutation': person?.salutation,
		'party.birthDate': person?.birthday ?? '',
		'party.email': contact.email ?? undefined,
		'party.phone': bestPhone(contact) ?? undefined,
		'party.address': contact.address ? addressLine(contact.address) : '',
		'party.ahv': health?.ahvNumber,
		'party.insurer': clinical ? insurerName : undefined,
		'issuer.name': issuer ? [issuer.firstName, issuer.lastName].filter(Boolean).join(' ') : tenant.name,
		'issue.date': new Intl.DateTimeFormat(tenant.locale, { dateStyle: 'medium', timeZone: 'Europe/Zurich' }).format(
			now,
		),
	};

	return { values, patient: contact.displayName, practice: tenant.name };
}

export function contractSnapshot(
	doc: ContractDocument | null,
	c: ReturnType<typeof contractValues>,
	terms: ContractTerms = {},
): ContractDocument | null {
	if (!doc) return null;
	const resolved = resolveContractPlaceholders(doc, { ...c.values, ...terms });
	return { ...resolved, attrs: { ...resolved.attrs, practiceName: c.practice, patientName: c.patient } };
}
