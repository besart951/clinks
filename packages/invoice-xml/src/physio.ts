import { mainProvider, type PhysioBillingData } from '@clinks/domain/physio-billing';
import { physioTariffType } from '@clinks/domain/physio-tariff';
import { invoiceTotals } from '@clinks/domain/money';
import { paymentDetails } from '@clinks/domain/qr-bill';
import { generalInvoiceXml, unknownGln, type GeneralInvoiceInput } from './general-invoice.ts';

/** The generalInvoice request of a physio invoice; `now` stamps the request. */
export function physioGeneralInvoice(data: PhysioBillingData, now: Date): GeneralInvoiceInput {
	const { invoice, patient, settings } = data;
	const physioCase = invoice.physioCase;
	const provider = mainProvider(data);
	const payment = paymentDetails(data.practice, invoice.number);
	const totals = invoiceTotals({ ...invoice, reminders: [] });
	const dates = invoice.lines.flatMap((line) => (line.date ? [line.date] : [])).sort();
	const tariffType = physioTariffType(physioCase.law);
	const insured = {
		familyname: patient.lastName,
		givenname: patient.firstName,
		salutation: patient.salutation,
		address: patient.address,
	};
	return {
		guid: invoice.id.replace(/-/g, ''),
		requestId: invoice.number,
		timestamp: Math.floor(now.getTime() / 1000),
		date: invoice.issueDate,
		language: 'de',
		modus: 'production',
		billingMode: physioCase.billingMode,
		biller: {
			gln: settings.gln,
			zsr: settings.zsr.replace(/[.\s]/g, '').toUpperCase(),
			company: data.practice.name,
			address: data.practice.address,
		},
		provider: {
			gln: provider?.gln ?? settings.gln,
			zsr: (provider?.zsr ?? '').replace(/[.\s]/g, '').toUpperCase(),
			person: {
				familyname: provider?.lastName ?? data.practice.name,
				givenname: provider?.firstName ?? '',
				address: data.practice.address,
			},
		},
		patient: {
			gender: physioCase.sex ?? 'female',
			birthdate: patient.birthday ?? '',
			ssn: patient.ahvNumber.replace(/\D/g, ''),
			person: insured,
		},
		insurer: {
			gln: unknownGln,
			name: data.insurer?.name ?? '',
			address: data.insurer?.address ?? data.practice.address,
		},
		referrer: physioCase.referrerGln
			? {
					gln: physioCase.referrerGln,
					person: { familyname: data.prescription?.doctor || '-', givenname: '', address: data.practice.address },
				}
			: null,
		law: { type: physioCase.law, insuredId: patient.insuranceNumber, caseDate: data.prescription?.issuedOn ?? null },
		treatment: {
			dateBegin: dates[0] ?? invoice.serviceFrom ?? invoice.issueDate,
			dateEnd: dates.at(-1) ?? invoice.serviceTo ?? invoice.issueDate,
			canton: settings.canton ?? 'ZH',
			reason: physioCase.reason,
			diagnosis: physioCase.diagnosis,
		},
		services: invoice.lines.map((line) => {
			const tariffLine = line.code !== undefined && line.points !== undefined && line.pointValue !== undefined;
			return {
				tariffType: line.tariff ?? (line.code ? tariffType : '999'),
				code: line.code ?? 'CLINKS',
				name: line.description,
				quantity: line.quantity,
				date: line.date ?? invoice.issueDate,
				providerGln: data.providers.find((p) => p.userId === line.providerId)?.gln ?? provider?.gln ?? settings.gln,
				unit: tariffLine ? line.points! : line.unitPrice / 100,
				unitFactor: tariffLine ? line.pointValue! / 1000 : 1,
				amount: (line.unitPrice * line.quantity) / 100,
				vatRate: line.vatRate / 100,
			};
		}),
		balance: { amount: totals.gross / 100, prepaid: totals.paid / 100, due: totals.balance / 100 },
		payment: {
			iban: payment?.iban.replace(/\s/g, '') ?? '',
			reference: payment?.reference?.value ?? '',
			creditor: data.practice.name,
			address: data.practice.address,
			days: data.practice.paymentTermDays,
		},
	};
}

export function physioGeneralInvoiceXml(data: PhysioBillingData, now: Date): string {
	return generalInvoiceXml(physioGeneralInvoice(data, now));
}
