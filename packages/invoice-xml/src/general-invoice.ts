import { unknownGln, type GeneralInvoiceInput, type XmlService } from './invoice-input.ts';
import { company, parties } from './invoice-parties.ts';
import { escape, tag, text } from './xml.ts';

export { unknownGln, type GeneralInvoiceInput, type XmlPerson, type XmlService } from './invoice-input.ts';

const namespace = 'http://www.forum-datenaustausch.ch/invoice';

/** CHF with two decimals, as the schema's doubles are written. */
function chf(value: number): string {
	return value.toFixed(2);
}

function balance(amounts: GeneralInvoiceInput['balance'], garant: boolean): string {
	return tag(
		'balance',
		{
			currency: 'CHF',
			amount: chf(amounts.amount),
			// Only tiers garant knows what the patient paid in advance.
			amount_prepaid: garant ? chf(amounts.prepaid) : null,
			amount_due: chf(amounts.due),
		},
		tag('vat', { vat: '0.00' }, tag('vat_rate', { vat_rate: '0', amount: chf(amounts.amount), vat: '0.00' })),
	);
}

function payment(details: GeneralInvoiceInput['payment']): string {
	return tag(
		/^\d{27}$/.test(details.reference) ? 'esrQR' : 'esrQRRed',
		{
			iban: details.iban,
			reference_number: details.reference,
			payment_period: `P${details.days}D`,
		},
		[tag('creditor', {}, company(details.creditor, details.address))],
	);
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

function invoiceBody(input: GeneralInvoiceInput, garant: boolean): string {
	const settlement = [...parties(input), balance(input.balance, garant)];
	return tag('body', { role: 'physiotherapist', place: 'practice' }, [
		tag('prolog', {}, [
			tag('package', { name: 'CLinks', version: '1' }),
			tag('generator', { name: 'CLinks', version: '1' }),
		]),
		garant ? tag('tiers_garant', {}, settlement) : tag('tiers_payant', { allowModification: 'false' }, settlement),
		payment(input.payment),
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
}

/** The request as XML, in the element order of generalInvoiceRequest_500.xsd. */
export function generalInvoiceXml(input: GeneralInvoiceInput): string {
	const garant = input.billingMode === 'tiers_garant';
	const to = garant ? unknownGln : input.insurer.gln;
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
			invoiceBody(input, garant),
		]) +
		'</invoice:request>\n'
	);
}
