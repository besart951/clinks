import { postalLines } from '@clinks/domain/address';
import { mainProvider, type PhysioBillingData } from '@clinks/domain/physio-billing';
import { billingModeLabelKeys, reclaimLabelKeys, treatmentReasonLabelKeys, type Translate } from './labels.ts';
import type { PdfReclaim, ReclaimLabels } from './reclaim-input.ts';
export type { PdfReclaim, ReclaimLabels } from './reclaim-input.ts';
export { drawReclaimParties, drawReclaimLines } from './reclaim-layout.ts';

/** The slip of a physio invoice: its parties and case, labelled in the workspace's language. */
export function physioReclaim(
	data: PhysioBillingData,
	t: Translate,
	date: (value: string) => string,
): { data: PdfReclaim; labels: ReclaimLabels; title: string } {
	const { invoice, patient, settings } = data;
	const physioCase = invoice.physioCase;
	const provider = mainProvider(data);
	const dates = invoice.lines.flatMap((line) => (line.date ? [line.date] : [])).sort();
	const from = dates[0] ?? invoice.serviceFrom ?? invoice.issueDate;
	const to = dates.at(-1) ?? invoice.serviceTo ?? invoice.issueDate;
	const labels = Object.fromEntries(
		Object.entries(reclaimLabelKeys).flatMap(([key, value]) => (key === 'title' ? [] : [[key, t(value)]])),
	) as ReclaimLabels;
	return {
		title: t(reclaimLabelKeys.title),
		labels,
		data: {
			billingMode: t(billingModeLabelKeys[physioCase.billingMode]),
			biller: { name: data.practice.name, gln: settings.gln, zsr: settings.zsr },
			provider: {
				name: provider ? `${provider.firstName} ${provider.lastName}`.trim() : data.practice.name,
				gln: provider?.gln ?? settings.gln,
				zsr: provider?.zsr ?? '',
			},
			patient: {
				name: `${patient.firstName} ${patient.lastName}`.trim(),
				address: postalLines(patient.address),
				birthdate: patient.birthday ? date(patient.birthday) : '–',
				ahv: patient.ahvNumber,
				insuredId: patient.insuranceNumber,
			},
			insurer: data.insurer?.name ?? '',
			law: physioCase.law,
			reason: t(treatmentReasonLabelKeys[physioCase.reason]),
			period: from === to ? date(from) : `${date(from)} – ${date(to)}`,
			canton: settings.canton ?? '',
			referrer: [data.prescription?.doctor, physioCase.referrerGln && `GLN ${physioCase.referrerGln}`]
				.filter(Boolean)
				.join(' · '),
			diagnosis: physioCase.diagnosis,
		},
	};
}
