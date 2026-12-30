import { invoiceTotals } from '@clinks/domain/money';
import { mainProvider, type PhysioBillingData } from '@clinks/domain/physio-billing';
import { physioTariffType } from '@clinks/domain/physio-tariff';
import { paymentDetails } from '@clinks/domain/qr-bill';
import { generalInvoiceXml, unknownGln, type GeneralInvoiceInput } from './general-invoice.ts';
import { normalizeZsr } from '@clinks/domain/formats';
import type { UserId } from '@clinks/domain/ids';

function physioParties(
	data: PhysioBillingData,
): Pick<GeneralInvoiceInput, 'biller' | 'provider' | 'patient' | 'insurer' | 'referrer'> {
	const { invoice, patient, settings } = data;
	const physioCase = invoice.physioCase;
	const provider = mainProvider(data);
	const insured = {
		familyname: patient.lastName,
		givenname: patient.firstName,
		salutation: patient.salutation,
		address: patient.address,
	};
	return {
		biller: {
			gln: settings.gln,
			zsr: normalizeZsr(settings.zsr),
			company: data.practice.name,
			address: data.practice.address,
		},
		provider: {
			gln: provider?.gln ?? settings.gln,
			zsr: normalizeZsr(provider?.zsr ?? ''),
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
	};
}

function physioServices(
	{ invoice, providers }: Pick<PhysioBillingData, 'invoice' | 'providers'>,
	defaultGln: string,
): GeneralInvoiceInput['services'] {
	const glnByUser = new Map<UserId, string>();
	for (const provider of providers) {
		if (!glnByUser.has(provider.userId)) glnByUser.set(provider.userId, provider.gln);
	}
	const tariffType = physioTariffType(invoice.physioCase.law);
	return invoice.lines.map((line) => {
		const { code, points, pointValue, providerId } = line;
		const tariffLine = code !== undefined && points !== undefined && pointValue !== undefined;
		const gln = providerId ? glnByUser.get(providerId) : undefined;
		return {
			tariffType: line.tariff ?? (code ? tariffType : '999'),
			code: code ?? 'CLINKS',
			name: line.description,
			quantity: line.quantity,
			date: line.date ?? invoice.issueDate,
			providerGln: gln ?? defaultGln,
			unit: tariffLine ? points : line.unitPrice / 100,
			unitFactor: tariffLine ? pointValue / 1000 : 1,
			amount: (line.unitPrice * line.quantity) / 100,
			vatRate: line.vatRate / 100,
		};
	});
}

function settlement(
	data: Pick<PhysioBillingData, 'invoice' | 'practice'>,
): Pick<GeneralInvoiceInput, 'payment' | 'balance'> {
	const { invoice } = data;
	const payment = paymentDetails(data.practice, invoice.number);
	const totals = invoiceTotals({ ...invoice, reminders: [] });
	return {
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

/** The generalInvoice request of a physio invoice; `now` stamps the request. */
export function physioGeneralInvoice(data: PhysioBillingData, now: Date): GeneralInvoiceInput {
	const { invoice, patient, settings } = data;
	const physioCase = invoice.physioCase;
	const parties = physioParties(data);
	const dates = invoice.lines.flatMap((line) => (line.date ? [line.date] : [])).sort();
	return {
		guid: invoice.id.replace(/-/g, ''),
		requestId: invoice.number,
		timestamp: Math.floor(now.getTime() / 1000),
		date: invoice.issueDate,
		language: 'de',
		modus: 'production',
		billingMode: physioCase.billingMode,
		...parties,
		law: { type: physioCase.law, insuredId: patient.insuranceNumber, caseDate: data.prescription?.issuedOn ?? null },
		treatment: {
			dateBegin: dates[0] ?? invoice.serviceFrom ?? invoice.issueDate,
			dateEnd: dates.at(-1) ?? invoice.serviceTo ?? invoice.issueDate,
			canton: settings.canton ?? 'ZH',
			reason: physioCase.reason,
			diagnosis: physioCase.diagnosis,
		},

		services: physioServices(data, parties.provider.gln),
		...settlement(data),
	};
}

export function physioGeneralInvoiceXml(data: PhysioBillingData, now: Date): string {
	return generalInvoiceXml(physioGeneralInvoice(data, now));
}
