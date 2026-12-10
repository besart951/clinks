import type { BillingMode } from '@clinks/domain/party-facets';
import type { TreatmentReason } from '@clinks/domain/physio-tariff';

/** Translation keys the PDF needs; the caller resolves them in the workspace's language. */
export const pdfLabelKeys = {
	invoice: 'ui.ws.invoice.invoice',
	creditNote: 'ui.ws.invoice.credit_note',
	dates: 'ui.ws.invoice.dates',
	servicePeriod: 'ui.ws.invoice.service_period',
	serviceDate: 'ui.ws.invoice.service_date',
	position: 'ui.ws.invoice.position',
	quantity: 'ui.ws.invoice.quantity',
	unitPrice: 'ui.ws.invoice.unit_price',
	vat: 'ui.ws.invoice.vat',
	amount: 'ui.ws.invoice.amount',
	net: 'ui.ws.invoice.net',
	vatOn: 'ui.ws.invoice.vat_on',
	total: 'ui.ws.invoice.total',
	thanks: 'ui.ws.invoice.thanks',
	message: 'ui.ws.invoice.reference',
	page: 'ui.ws.pdf.page',
	reminder: 'ui.ws.pdf.reminder',
	reminderDates: 'ui.ws.pdf.reminder_dates',
	reminderIntro: 'ui.ws.pdf.reminder_intro',
	reminderOpen: 'ui.ws.pdf.reminder_open',
	reminderFee: 'ui.ws.pdf.reminder_fee',
	reminderPreviousFees: 'ui.ws.pdf.reminder_previous_fees',
	reminderInterest: 'ui.ws.pdf.reminder_interest',
	reminderDue: 'ui.ws.pdf.reminder_due',
	paymentPart: 'ui.ws.invoice.payment_part',
	receipt: 'ui.ws.pdf.receipt',
	account: 'ui.ws.invoice.account',
	reference: 'ui.ws.invoice.reference_label',
	additionalInfo: 'ui.ws.invoice.additional_info',
	payableBy: 'ui.ws.invoice.payable_by',
	payableByBlank: 'ui.ws.pdf.payable_by_blank',
	currency: 'ui.ws.invoice.currency',
	acceptancePoint: 'ui.ws.pdf.acceptance_point',
	separate: 'ui.ws.pdf.separate',
} as const;

export type PdfLabel = keyof typeof pdfLabelKeys;
export type Translate = (key: string, params?: Record<string, string | number>) => string;

/** Translation keys of the Rückforderungsbeleg. */
export const reclaimLabelKeys = {
	title: 'ui.ws.reclaim.title',
	biller: 'ui.ws.reclaim.biller',
	provider: 'ui.ws.reclaim.provider',
	patient: 'ui.ws.reclaim.patient',
	insurer: 'ui.ws.reclaim.insurer',
	billingMode: 'ui.ws.reclaim.billing_mode',
	law: 'ui.ws.reclaim.law',
	reason: 'ui.ws.reclaim.reason',
	period: 'ui.ws.reclaim.period',
	canton: 'ui.ws.reclaim.canton',
	referrer: 'ui.ws.reclaim.referrer',
	diagnosis: 'ui.ws.reclaim.diagnosis',
	birthdate: 'ui.ws.reclaim.birthdate',
	ahv: 'ui.ws.reclaim.ahv',
	insuredId: 'ui.ws.reclaim.insured_id',
	date: 'ui.ws.reclaim.date',
	tariff: 'ui.ws.reclaim.tariff',
	code: 'ui.ws.reclaim.code',
	description: 'ui.ws.reclaim.description',
	quantity: 'ui.ws.reclaim.quantity',
	points: 'ui.ws.reclaim.points',
	pointValue: 'ui.ws.reclaim.point_value',
	amount: 'ui.ws.reclaim.amount',
} as const;

export const billingModeLabelKeys = {
	tiers_garant: 'ui.ws.reclaim.tiers_garant',
	tiers_payant: 'ui.ws.reclaim.tiers_payant',
} as const satisfies Record<BillingMode, string>;

export const treatmentReasonLabelKeys = {
	disease: 'ui.ws.reclaim.reason_disease',
	accident: 'ui.ws.reclaim.reason_accident',
	maternity: 'ui.ws.reclaim.reason_maternity',
	prevention: 'ui.ws.reclaim.reason_prevention',
	birthdefect: 'ui.ws.reclaim.reason_birthdefect',
	unknown: 'ui.ws.reclaim.reason_unknown',
} as const satisfies Record<TreatmentReason, string>;
