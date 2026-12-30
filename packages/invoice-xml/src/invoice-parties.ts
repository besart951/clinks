import type { Address } from '@clinks/domain/address';
import { unknownGln, type GeneralInvoiceInput, type XmlPerson } from './invoice-input.ts';
import { tag, text } from './xml.ts';

function postal(address: Address): string {
	const street = [address.street, address.houseNumber].filter(Boolean).join(' ');
	return tag('postal', {}, [
		...(street ? [text('street', street)] : []),
		text('zip', address.zip || '0000'),
		text('city', address.city || '-'),
		text('country', address.country || 'CH', { country_code: address.country || 'CH' }),
	]);
}

/** A person; one without a given name (a practice, «Dr. med. Meier» as written) is written as a company. */
function person(value: XmlPerson): string {
	if (!value.givenname.trim()) return company(value.familyname, value.address);
	return tag('person', { salutation: value.salutation }, [
		text('familyname', value.familyname),
		text('givenname', value.givenname),
		postal(value.address),
	]);
}

export function company(name: string, address: Address): string {
	return tag('company', {}, [text('companyname', name), postal(address)]);
}

/** The parties of the case: biller, debitor, provider, patient, guarantor and the referrer. */
export function parties(
	input: Pick<GeneralInvoiceInput, 'billingMode' | 'biller' | 'patient' | 'insurer' | 'provider' | 'referrer'>,
): string[] {
	const patient = person(input.patient.person);
	const biller = company(input.biller.company, input.biller.address);
	const provider = person(input.provider.person);
	const garant = input.billingMode === 'tiers_garant';
	const { gender, birthdate, ssn } = input.patient;
	const patientAttributes = { gender, sex: gender, birthdate, ssn };
	const referrer = input.referrer
		? [tag('partner', { type: 'referrer', gln: input.referrer.gln }, person(input.referrer.person))]
		: [];
	return [
		tag('billers', {}, [
			tag('biller_gln', { gln: input.biller.gln }, biller),
			...(input.biller.zsr ? [tag('biller_zsr', { zsr: input.biller.zsr }, biller)] : []),
		]),
		// Under tiers garant the patient pays and is the debitor; under tiers payant the insurer.
		tag(
			'debitor',
			{ gln: garant ? unknownGln : input.insurer.gln },
			garant ? patient : company(input.insurer.name, input.insurer.address),
		),
		tag('providers', {}, [
			tag('provider_gln', { gln: input.provider.gln, gln_location: input.biller.gln }, provider),
			...(input.provider.zsr ? [tag('provider_zsr', { zsr: input.provider.zsr }, provider)] : []),
		]),
		...(garant
			? []
			: [tag('insurance', { gln: input.insurer.gln }, company(input.insurer.name, input.insurer.address))]),
		tag('patient', patientAttributes, patient),
		tag('guarantor', {}, patient),
		// Optional under tiers garant, required (possibly empty) under tiers payant.
		...(garant && referrer.length === 0 ? [] : [tag('partners', {}, referrer)]),
	];
}
