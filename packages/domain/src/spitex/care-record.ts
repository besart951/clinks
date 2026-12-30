import type {
	AppointmentId,
	CareGoalId,
	DocumentId,
	MedicationId,
	PartyId,
	UserId,
	VitalLimitsId,
	VitalSignId,
	WoundEntryId,
	WoundId,
} from '../shared/ids.ts';
import type { CalendarDate, TenantOwned, Timestamp } from '../shared/records.ts';

/** How a care goal stands at the last evaluation. */
export const careGoalStatuses = ['on_track', 'attention', 'reached'] as const;
export type CareGoalStatus = (typeof careGoalStatuses)[number];
export const isCareGoalStatus = (value: string): value is CareGoalStatus =>
	(careGoalStatuses as readonly string[]).includes(value);

export type CareGoal = TenantOwned<CareGoalId> & {
	partyId: PartyId;
	title: string;
	measures: string;
	status: CareGoalStatus;
	note: string;
};

/** Who handles a medication: the Spitex prepares it, the client takes it alone, or it is a reserve when needed. */
export const medicationHandlings = ['spitex_prepares', 'self', 'reserve'] as const;
export type MedicationHandling = (typeof medicationHandlings)[number];
export const isMedicationHandling = (value: string): value is MedicationHandling =>
	(medicationHandlings as readonly string[]).includes(value);

/** The four times of day of a medication plan, in their order. */
export const doseTimes = ['doseMorning', 'doseNoon', 'doseEvening', 'doseNight'] as const;
export type DoseTime = (typeof doseTimes)[number];

export type Medication = TenantOwned<MedicationId> & {
	partyId: PartyId;
	name: string;
	form: string;
	doseMorning: string;
	doseNoon: string;
	doseEvening: string;
	doseNight: string;
	asNeeded: string;
	handling: MedicationHandling;
	prescribedBy: string;
	validFrom: CalendarDate;
	stoppedOn: CalendarDate | null;
};

/** Taken on that day: started and not yet stopped (a medication stopped today is no longer given). */
export function isActiveMedication(medication: Pick<Medication, 'validFrom' | 'stoppedOn'>, day: CalendarDate) {
	return medication.validFrom <= day && (medication.stoppedOn === null || medication.stoppedOn > day);
}

/** The measured values, each in whole units: mmHg, beats a minute, grams, tenths of °C and of mmol/l. */
export const vitalFields = [
	'systolic',
	'diastolic',
	'pulse',
	'weightGrams',
	'temperatureTenths',
	'glucoseTenths',
	'spo2',
] as const;
export type VitalField = (typeof vitalFields)[number];
export type VitalValues = { [Field in VitalField]: number | null };

/** Input bounds apply to stored integers. A warning limit never changes what can be recorded. */
export const vitalScales = {
	systolic: { min: 40, max: 300, factor: 1 },
	diastolic: { min: 20, max: 200, factor: 1 },
	pulse: { min: 20, max: 250, factor: 1 },
	weightGrams: { min: 1_000, max: 400_000, factor: 1_000 },
	temperatureTenths: { min: 300, max: 450, factor: 10 },
	glucoseTenths: { min: 5, max: 500, factor: 10 },
	spo2: { min: 1, max: 100, factor: 1 },
} as const satisfies Record<VitalField, { min: number; max: number; factor: number }>;

export type VitalSign = TenantOwned<VitalSignId> &
	VitalValues & {
		partyId: PartyId;
		appointmentId: AppointmentId | null;
		measuredAt: Timestamp;
		measuredBy: UserId;
		note: string;
	};

export type VitalRange = { min?: number; max?: number };
export type VitalLimitSet = Partial<Record<VitalField, VitalRange>>;

export type VitalLimits = TenantOwned<VitalLimitsId> & { partyId: PartyId; limits: VitalLimitSet };

/** Usual limits for an adult, until the physician sets the client's own. */
export const defaultVitalLimits = {
	systolic: { min: 90, max: 160 },
	diastolic: { min: 50, max: 100 },
	pulse: { min: 50, max: 110 },
	temperatureTenths: { min: 355, max: 380 },
	glucoseTenths: { min: 40, max: 150 },
} as const satisfies VitalLimitSet;

export type VitalWarning = { field: VitalField; value: number; limit: number; direction: 'below' | 'above' };

/** The values outside the client's limits (defaults where none are set), in the order of `vitalFields`. */
export function vitalWarnings(values: Partial<VitalValues>, limits: VitalLimitSet = {}): VitalWarning[] {
	const merged: VitalLimitSet = { ...defaultVitalLimits, ...limits };
	return vitalFields.flatMap((field): VitalWarning[] => {
		const value = values[field];
		const range = merged[field];
		if (value === null || value === undefined || !range) return [];
		if (range.min !== undefined && value < range.min) return [{ field, value, limit: range.min, direction: 'below' }];
		if (range.max !== undefined && value > range.max) return [{ field, value, limit: range.max, direction: 'above' }];
		return [];
	});
}

export type Wound = TenantOwned<WoundId> & {
	partyId: PartyId;
	location: string;
	kind: string;
	since: CalendarDate | null;
	healedOn: CalendarDate | null;
};

export type WoundEntry = TenantOwned<WoundEntryId> & {
	woundId: WoundId;
	partyId: PartyId;
	appointmentId: AppointmentId | null;
	recordedAt: Timestamp;
	recordedBy: UserId;
	lengthMm: number | null;
	widthMm: number | null;
	condition: string;
	material: string;
	changeEveryDays: number | null;
	photoDocumentId: DocumentId | null;
};

/** Length times width in mm², the usual estimate of a wound's area; null without both. */
export function woundArea(entry: Pick<WoundEntry, 'lengthMm' | 'widthMm'>): number | null {
	return entry.lengthMm === null || entry.widthMm === null ? null : entry.lengthMm * entry.widthMm;
}

export type WoundTrend = { area: number; previous: number; change: number } | null;

/**
 * How the area changed since the entry before the latest one (both measured): `change` is the share, negative
 * while the wound heals. Null with fewer than two measured entries or a previous area of zero.
 */
export function woundTrend(entries: readonly Pick<WoundEntry, 'recordedAt' | 'lengthMm' | 'widthMm'>[]): WoundTrend {
	const measured = entries
		.map((entry) => ({ at: entry.recordedAt, area: woundArea(entry) }))
		.filter((entry): entry is { at: Timestamp; area: number } => entry.area !== null)
		.sort((a, b) => a.at.localeCompare(b.at));
	if (measured.length < 2) return null;
	const { area } = measured[measured.length - 1];
	const previous = measured[measured.length - 2].area;
	return previous === 0 ? null : { area, previous, change: (area - previous) / previous };
}
