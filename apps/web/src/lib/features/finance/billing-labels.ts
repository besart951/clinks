import { type PhysioCheck, type PhysioIssue } from '@clinks/domain/physio-billing';
import { type PhysioCode, type PhysioLaw, type TreatmentReason } from '@clinks/domain/physio-tariff';

/** The tariff positions as the invoice names them, in the workspace's language. */
export const physioCodeLabels = {
	'7301': 'ui.ws.tariff.general',
	'7311': 'ui.ws.tariff.complex',
	'7313': 'ui.ws.tariff.hippo',
	'7330': 'ui.ws.tariff.group',
	'7340': 'ui.ws.tariff.mtt',
	'7350': 'ui.ws.tariff.first',
	'7351': 'ui.ws.tariff.children',
	'7352': 'ui.ws.tariff.pool',
	'7353': 'ui.ws.tariff.hippo_site',
	'7354': 'ui.ws.tariff.travel',
	'7361': 'ui.ws.tariff.material',
	'7362': 'ui.ws.tariff.probe_vaginal',
	'7363': 'ui.ws.tariff.probe_anal',
} as const satisfies Record<PhysioCode, string>;

export const physioLawLabels = {
	KVG: 'ui.ws.physio_billing.law_kvg',
	UVG: 'ui.ws.physio_billing.law_uvg',
	IVG: 'ui.ws.physio_billing.law_ivg',
	MVG: 'ui.ws.physio_billing.law_mvg',
	VVG: 'ui.ws.physio_billing.law_vvg',
} as const satisfies Record<PhysioLaw, string>;

export const treatmentReasonLabels = {
	disease: 'ui.ws.reclaim.reason_disease',
	accident: 'ui.ws.reclaim.reason_accident',
	maternity: 'ui.ws.reclaim.reason_maternity',
	prevention: 'ui.ws.reclaim.reason_prevention',
	birthdefect: 'ui.ws.reclaim.reason_birthdefect',
	unknown: 'ui.ws.reclaim.reason_unknown',
} as const satisfies Record<TreatmentReason, string>;

export const physioCheckLabels = {
	practice_gln: 'ui.ws.physio_billing.check_practice_gln',
	practice_zsr: 'ui.ws.physio_billing.check_practice_zsr',
	provider_gln: 'ui.ws.physio_billing.check_provider_gln',
	insured_id: 'ui.ws.physio_billing.check_insured_id',
	ahv_number: 'ui.ws.physio_billing.check_ahv_number',
	patient_birthdate: 'ui.ws.physio_billing.check_patient_birthdate',
	patient_sex: 'ui.ws.physio_billing.check_patient_sex',
	prescription_missing: 'ui.ws.physio_billing.check_prescription_missing',
	prescription_dates: 'ui.ws.physio_billing.check_prescription_dates',
	prescription_start: 'ui.ws.physio_billing.check_prescription_start',
	sessions_exceeded: 'ui.ws.physio_billing.check_sessions_exceeded',
	two_sessions: 'ui.ws.physio_billing.check_two_sessions',
	surcharge_alone: 'ui.ws.physio_billing.check_surcharge_alone',
	first_treatment_twice: 'ui.ws.physio_billing.check_first_treatment_twice',
	probes_together: 'ui.ws.physio_billing.check_probes_together',
	referrer_gln: 'ui.ws.physio_billing.check_referrer_gln',
	diagnosis: 'ui.ws.physio_billing.check_diagnosis',
	intermediary_needed: 'ui.ws.physio_billing.check_intermediary_needed',
	line_amount: 'ui.ws.physio_billing.check_line_amount',
} as const satisfies Record<PhysioCheck, string>;

/** Where an issue is corrected: a field of the case on the invoice, or a page elsewhere. */
export const issueTargets = {
	practice: { path: '/settings/tariffs' },
	provider: { path: '/settings/team' },
	patient: { contact: true },
	prescription: { anchor: 'physio-prescription' },
	case: { anchor: 'physio-case' },
	lines: { anchor: 'invoice-lines' },
} as const satisfies Record<PhysioIssue['field'], { path: string } | { anchor: string } | { contact: true }>;
