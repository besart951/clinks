import type { Address } from '@clinks/domain/address';

/** A person on the invoice: name and postal address; `salutation` as written («Frau», «Herr»). */
export interface XmlPerson {
	familyname: string;
	givenname: string;
	salutation?: string;
	address: Address;
}

/** One service: tariff type and code, quantity, day, who gave it, points (`unit`) times point value (`unitFactor`). */
export interface XmlService {
	tariffType: string;
	code: string;
	name: string;
	quantity: number;
	date: string;
	providerGln: string;
	/** Taxpunkte, or the price in CHF for lines billed in francs. */
	unit: number;
	/** Taxpunktwert in CHF; 1 for lines billed in francs. */
	unitFactor: number;
	/** In CHF. */
	amount: number;
	vatRate: number;
}

/** Everything a generalInvoice 5.0 request for physiotherapy needs, already checked and in CHF. */
export interface GeneralInvoiceInput {
	/** Unique per request; the invoice id without dashes. */
	guid: string;
	/** The invoice number. */
	requestId: string;
	/** Unix seconds and ISO date of issuing. */
	timestamp: number;
	date: string;
	language: 'de' | 'fr' | 'it';
	modus: 'production' | 'test';
	billingMode: 'tiers_garant' | 'tiers_payant';
	biller: { gln: string; zsr: string; company: string; address: Address };
	provider: { gln: string; zsr: string; person: XmlPerson };
	patient: { gender: 'male' | 'female'; birthdate: string; ssn: string; person: XmlPerson };
	/** The insurer: the debitor and recipient under tiers payant. */
	insurer: { gln: string; name: string; address: Address };
	referrer: { gln: string; person: XmlPerson } | null;
	law: { type: 'KVG' | 'UVG' | 'IVG' | 'MVG' | 'VVG'; insuredId: string; caseDate: string | null };
	treatment: { dateBegin: string; dateEnd: string; canton: string; reason: string; diagnosis: string };
	services: XmlService[];
	/** In CHF. */
	balance: { amount: number; prepaid: number; due: number };
	/** A QR reference (27 digits) goes as esrQR, a creditor reference (RF…) or none as esrQRRed. */
	payment: { iban: string; reference: string; creditor: string; address: Address; days: number };
}

/** Where the placeholder GLN stands when a party has none, as the Forum Datenaustausch examples use it. */
export const unknownGln = '2000000000000';

const namespace = 'http://www.forum-datenaustausch.ch/invoice';

function escape(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** CHF with two decimals, as the schema's doubles are written. */
function chf(value: number): string {
	return value.toFixed(2);
}

type Attributes = Record<string, string | number | null | undefined>;

function attributesOf(attributes: Attributes): string {
	return Object.entries(attributes)
		.filter(([, value]) => value !== null && value !== undefined && value !== '')
		.map(([key, value]) => ` ${key}="${escape(String(value))}"`)
		.join('');
}

/** An element holding other elements (already XML), or empty. */
function tag(name: string, attributes: Attributes = {}, children: string[] | string | null = null): string {
	const body = Array.isArray(children) ? children.join('') : (children ?? '');
	return body
		? `<invoice:${name}${attributesOf(attributes)}>${body}</invoice:${name}>`
		: `<invoice:${name}${attributesOf(attributes)}/>`;
}

/** An element holding text, escaped. */
function text(name: string, value: string, attributes: Attributes = {}): string {
	return `<invoice:${name}${attributesOf(attributes)}>${escape(value)}</invoice:${name}>`;
}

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

function company(name: string, address: Address): string {
	return tag('company', {}, [text('companyname', name), postal(address)]);
}

/** The parties of the case: biller, debitor, provider, patient, guarantor and the referrer. */
function parties(input: GeneralInvoiceInput): string[] {
	const patient = person(input.patient.person);
	const garant = input.billingMode === 'tiers_garant';
	const { gender, birthdate, ssn } = input.patient;
	const patientAttributes = { gender, sex: gender, birthdate, ssn };
	const referrer = input.referrer
		? [tag('partner', { type: 'referrer', gln: input.referrer.gln }, person(input.referrer.person))]
		: [];
	return [
		tag('billers', {}, [
			tag('biller_gln', { gln: input.biller.gln }, company(input.biller.company, input.biller.address)),
			...(input.biller.zsr
				? [tag('biller_zsr', { zsr: input.biller.zsr }, company(input.biller.company, input.biller.address))]
				: []),
		]),
		// Under tiers garant the patient pays and is the debitor; under tiers payant the insurer.
		tag(
			'debitor',
			{ gln: garant ? unknownGln : input.insurer.gln },
			garant ? patient : company(input.insurer.name, input.insurer.address),
		),
		tag('providers', {}, [
			tag('provider_gln', { gln: input.provider.gln, gln_location: input.biller.gln }, person(input.provider.person)),
			...(input.provider.zsr ? [tag('provider_zsr', { zsr: input.provider.zsr }, person(input.provider.person))] : []),
		]),
		...(garant
			? []
			: [tag('insurance', { gln: input.insurer.gln }, company(input.insurer.name, input.insurer.address))]),
		tag('patient', patientAttributes, patient),
		tag('guarantor', {}, patient),
		// Optional under tiers garant, required (possibly empty) under tiers payant.
		...(garant && referrer.length === 0 ? [] : [tag('partners', {}, referrer)]),
		tag(
			'balance',
			{
				currency: 'CHF',
				amount: chf(input.balance.amount),
				// Only tiers garant knows what the patient paid in advance.
				amount_prepaid: garant ? chf(input.balance.prepaid) : null,
				amount_due: chf(input.balance.due),
			},
			tag('vat', { vat: '0.00' }, tag('vat_rate', { vat_rate: '0', amount: chf(input.balance.amount), vat: '0.00' })),
		),
	];
}

function service(entry: XmlService, index: number): string {
	return tag('service', {
		record_id: index + 1,
		tariff_type: entry.tariffType,
		code: entry.code,
		name: entry.name,
		session: 1,
		quantity: entry.quantity,
		date_begin: `${entry.date}T00:00:00`,
		provider_id: entry.providerGln,
		responsible_id: entry.providerGln,
		unit: entry.unit,
		unit_factor: entry.unitFactor,
		amount: chf(entry.amount),
		vat_rate: entry.vatRate,
	});
}

/** The request as XML, in the element order of generalInvoiceRequest_500.xsd. */
export function generalInvoiceXml(input: GeneralInvoiceInput): string {
	const garant = input.billingMode === 'tiers_garant';
	const to = garant ? unknownGln : input.insurer.gln;
	const body = tag('body', { role: 'physiotherapist', place: 'practice' }, [
		tag('prolog', {}, [
			tag('package', { name: 'CLinks', version: '1' }),
			tag('generator', { name: 'CLinks', version: '1' }),
		]),
		garant
			? tag('tiers_garant', {}, parties(input))
			: tag('tiers_payant', { allowModification: 'false' }, parties(input)),
		tag(
			/^\d{27}$/.test(input.payment.reference) ? 'esrQR' : 'esrQRRed',
			{
				iban: input.payment.iban,
				reference_number: input.payment.reference,
				payment_period: `P${input.payment.days}D`,
			},
			[tag('creditor', {}, company(input.payment.creditor, input.payment.address))],
		),
		tag('law', {
			type: input.law.type,
			insured_id: input.law.insuredId,
			case_date: input.law.caseDate,
		}),
		tag(
			'treatment',
			{
				date_begin: input.treatment.dateBegin,
				date_end: input.treatment.dateEnd,
				canton: input.treatment.canton,
				reason: input.treatment.reason,
			},
			input.treatment.diagnosis ? text('diagnosis', input.treatment.diagnosis, { type: 'freetext' }) : null,
		),
		tag('services', {}, input.services.map(service)),
	]);
	return (
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		`<invoice:request xmlns:invoice="${namespace}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"` +
		` xsi:schemaLocation="${namespace} generalInvoiceRequest_500.xsd" language="${input.language}" modus="${input.modus}" guid="${escape(input.guid)}">` +
		tag('processing', {}, tag('transport', { from: input.biller.gln, to }, tag('via', { via: to, sequence_id: 1 }))) +
		tag('payload', { request_type: 'invoice', request_subtype: 'normal' }, [
			tag('invoice', {
				request_timestamp: input.timestamp,
				request_date: `${input.date}T00:00:00`,
				request_id: input.requestId,
			}),
			body,
		]) +
		'</invoice:request>\n'
	);
}
