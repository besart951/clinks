import { vitalScales, type CareGoalStatus, type MedicationHandling, type VitalField } from '@clinks/domain/care-record';

export const careGoalStatusLabels = {
	on_track: 'ui.ws.record.goal_on_track',
	attention: 'ui.ws.record.goal_attention',
	reached: 'ui.ws.record.goal_reached',
} as const satisfies Record<CareGoalStatus, string>;

export const careGoalStatusTone = {
	on_track: 'neutral',
	attention: 'warning',
	reached: 'success',
} as const satisfies Record<CareGoalStatus, 'neutral' | 'warning' | 'success'>;

export const medicationHandlingLabels = {
	spitex_prepares: 'ui.ws.record.handling_spitex',
	self: 'ui.ws.record.handling_self',
	reserve: 'ui.ws.record.handling_reserve',
} as const satisfies Record<MedicationHandling, string>;

export const vitalLabels = {
	systolic: 'ui.ws.record.vital_systolic',
	diastolic: 'ui.ws.record.vital_diastolic',
	pulse: 'ui.ws.record.vital_pulse',
	weightGrams: 'ui.ws.record.vital_weight',
	temperatureTenths: 'ui.ws.record.vital_temperature',
	glucoseTenths: 'ui.ws.record.vital_glucose',
	spo2: 'ui.ws.record.vital_oxygen',
} as const satisfies Record<VitalField, string>;

/** How a value is typed and shown: whole units, or a decimal the database keeps as an integer. */
const vitalUnits = {
	systolic: 'mmHg',
	diastolic: 'mmHg',
	pulse: '/min',
	weightGrams: 'kg',
	temperatureTenths: '°C',
	glucoseTenths: 'mmol/l',
	spo2: '%',
} as const satisfies Record<VitalField, string>;

export function vitalUnit(field: VitalField) {
	return vitalUnits[field];
}

/** What a person types («61,5») as the stored integer (61500 g); null when empty, NaN when not a number. */
export function parseVital(field: VitalField, text: string): number | null {
	const trimmed = text.trim().replace(',', '.');
	if (!trimmed) return null;
	const value = Number(trimmed);
	if (
		field === 'spo2' &&
		(!Number.isInteger(value) || value < vitalScales[field].min || value > vitalScales[field].max)
	)
		return Number.NaN;
	return Number.isFinite(value) ? Math.round(value * vitalScales[field].factor) : Number.NaN;
}

/** The stored integer as typed and read: 61500 g → «61.5». */
export function vitalText(field: VitalField, value: number | null): string {
	if (value === null) return '';
	const { factor } = vitalScales[field];
	return String(value / factor);
}
