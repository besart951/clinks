import {
	careGoalStatuses,
	isActiveMedication,
	medicationHandlings,
	vitalFields,
	vitalWarnings,
	woundTrend,
	type CareGoal,
	type CareGoalStatus,
	type Medication,
	type MedicationHandling,
	type VitalField,
	type VitalLimits,
	type VitalLimitSet,
	type VitalSign,
	type VitalValues,
	type VitalWarning,
	type Wound,
	type WoundEntry,
	type WoundTrend,
} from '@clinks/domain/care-record';
import { toCalendarDate } from '@clinks/domain/dates';
import type { AppointmentId, PartyId, WoundId } from '@clinks/domain/ids';
import type { StoredDocument } from '@clinks/domain/documents';
import type { ClinicalNote } from '@clinks/domain/physio';
import type { CalendarDate, Timestamp } from '@clinks/domain/records';
import type { Draft } from '@clinks/contracts/repository';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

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
const vitalScale = {
	systolic: { factor: 1, unit: 'mmHg' },
	diastolic: { factor: 1, unit: 'mmHg' },
	pulse: { factor: 1, unit: '/min' },
	weightGrams: { factor: 1000, unit: 'kg' },
	temperatureTenths: { factor: 10, unit: '°C' },
	glucoseTenths: { factor: 10, unit: 'mmol/l' },
	spo2: { factor: 1, unit: '%' },
} as const satisfies Record<VitalField, { factor: number; unit: string }>;

export function vitalUnit(field: VitalField) {
	return vitalScale[field].unit;
}

/** What a person types («61,5») as the stored integer (61500 g); null when empty, NaN when not a number. */
export function parseVital(field: VitalField, text: string): number | null {
	const trimmed = text.trim().replace(',', '.');
	if (!trimmed) return null;
	const value = Number(trimmed);
	if (field === 'spo2' && (!Number.isInteger(value) || value < 1 || value > 100)) return Number.NaN;
	return Number.isFinite(value) ? Math.round(value * vitalScale[field].factor) : Number.NaN;
}

/** The stored integer as typed and read: 61500 g → «61.5». */
export function vitalText(field: VitalField, value: number | null): string {
	if (value === null) return '';
	const { factor } = vitalScale[field];
	return factor === 1 ? String(value) : String(Math.round((value / factor) * 10) / 10);
}

export type WoundView = { wound: Wound; entries: WoundEntry[]; trend: WoundTrend };

export type TimelineItem =
	| { kind: 'note'; at: string; note: ClinicalNote }
	| { kind: 'vital'; at: string; vital: VitalSign }
	| { kind: 'medication_started' | 'medication_stopped'; at: string; medication: Medication }
	| { kind: 'wound'; at: string; entry: WoundEntry; wound: Wound | undefined };

type RecordData = {
	goals: CareGoal[];
	medications: Medication[];
	limits: VitalLimits | null;
	vitals: VitalSign[];
	wounds: Wound[];
	entries: WoundEntry[];
	notes: ClinicalNote[];
	photos: StoredDocument[];
};

export type GoalInput = Pick<CareGoal, 'title' | 'measures' | 'status' | 'note'>;
export type MedicationInput = Omit<Draft<Medication>, 'partyId'>;
export type WoundInput = Pick<Wound, 'location' | 'kind' | 'since'>;
export type WoundEntryInput = Pick<
	WoundEntry,
	'woundId' | 'lengthMm' | 'widthMm' | 'condition' | 'material' | 'changeEveryDays' | 'photoDocumentId'
>;

/**
 * A client's care record: goals, medication plan, vital signs, wounds and their history together. Planners read
 * and keep all of it; staff read what the streams give them and add vital signs and wound entries on a visit.
 */
export class CareRecord {
	readonly resource: Resource<RecordData>;
	#workspace: Workspace;
	#partyId: PartyId;

	constructor(workspace: Workspace, partyId: PartyId) {
		this.#workspace = workspace;
		this.#partyId = partyId;
		const { api, session } = workspace;
		const ofParty = <Row extends { partyId: PartyId }>(row: Row) => row.partyId === partyId;
		this.resource = new Resource(
			workspace.db,
			['careGoals', 'medications', 'vitalLimits', 'vitalSigns', 'wounds', 'woundEntries', 'notes', 'documents'],
			async () => {
				const plans = session.can('spitex.read');
				const [goals, medications, limits, vitals, wounds, entries, notes, photos] = await Promise.all([
					api.careGoals.list(ofParty),
					api.medications.list(ofParty),
					api.vitalLimits.list(ofParty),
					api.vitalSigns.list(ofParty),
					api.wounds.list(ofParty),
					api.woundEntries.list(ofParty),
					plans ? api.spitexNotes.list((row) => row.partyId === partyId && row.kind === 'spitex') : [],
					plans
						? api.documents.list(
								(row) =>
									row.mimeType.startsWith('image/') &&
									row.targets.some((target) => target.kind === 'party' && target.id === partyId),
							)
						: [],
				]);
				return { goals, medications, limits: limits[0] ?? null, vitals, wounds, entries, notes, photos };
			},
		);
	}

	get canWrite() {
		return this.#workspace.session.can('spitex.write');
	}

	get #today(): CalendarDate {
		return toCalendarDate(new Date());
	}

	get goals(): CareGoal[] {
		const order = (goal: CareGoal) => careGoalStatuses.indexOf(goal.status);
		return [...(this.resource.data?.goals ?? [])].sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title));
	}

	get medications(): Medication[] {
		return (this.resource.data?.medications ?? [])
			.filter((m) => isActiveMedication(m, this.#today))
			.sort((a, b) => medicationHandlings.indexOf(a.handling) - medicationHandlings.indexOf(b.handling));
	}

	get stopped(): Medication[] {
		return (this.resource.data?.medications ?? [])
			.filter((m) => m.stoppedOn !== null && m.stoppedOn <= this.#today)
			.sort((a, b) => (b.stoppedOn ?? '').localeCompare(a.stoppedOn ?? ''));
	}

	get limits(): VitalLimitSet {
		return this.resource.data?.limits?.limits ?? {};
	}

	/** Newest first. */
	get vitals(): VitalSign[] {
		return [...(this.resource.data?.vitals ?? [])].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
	}

	/** The latest value of each kind, wherever it was measured. */
	get latest(): Partial<Record<VitalField, { value: number; at: Timestamp }>> {
		const latest: Partial<Record<VitalField, { value: number; at: Timestamp }>> = {};
		for (const vital of this.vitals)
			for (const field of vitalFields) {
				const value = vital[field];
				if (value != null && !latest[field]) latest[field] = { value, at: vital.measuredAt };
			}
		return latest;
	}

	warnings(values: Partial<VitalValues>): VitalWarning[] {
		return vitalWarnings(values, this.limits);
	}

	/** Blood pressure, oldest first, the last twelve readings. */
	get pressure(): VitalSign[] {
		return this.vitals
			.filter((v) => v.systolic !== null && v.diastolic !== null)
			.slice(0, 12)
			.reverse();
	}

	get wounds(): WoundView[] {
		const entries = this.resource.data?.entries ?? [];
		return (this.resource.data?.wounds ?? [])
			.filter((wound) => wound.healedOn === null)
			.map((wound) => {
				const own = entries
					.filter((entry) => entry.woundId === wound.id)
					.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
				return { wound, entries: own, trend: woundTrend(own) };
			});
	}

	get photos(): StoredDocument[] {
		return this.resource.data?.photos ?? [];
	}

	photo(entry: WoundEntry): StoredDocument | undefined {
		return entry.photoDocumentId ? this.photos.find((doc) => doc.id === entry.photoDocumentId) : undefined;
	}

	/** Notes, vital signs, medication changes and wound entries, newest first. */
	get timeline(): TimelineItem[] {
		const data = this.resource.data;
		if (!data) return [];
		const items: TimelineItem[] = [
			...data.notes.map((note) => ({ kind: 'note' as const, at: note.date, note })),
			...data.vitals.map((vital) => ({ kind: 'vital' as const, at: vital.measuredAt, vital })),
			...data.medications.map((medication) => ({
				kind: 'medication_started' as const,
				at: medication.validFrom,
				medication,
			})),
			...data.medications
				.filter((medication) => medication.stoppedOn !== null)
				.map((medication) => ({ kind: 'medication_stopped' as const, at: medication.stoppedOn!, medication })),
			...data.entries.map((entry) => ({
				kind: 'wound' as const,
				at: entry.recordedAt,
				entry,
				wound: data.wounds.find((wound) => wound.id === entry.woundId),
			})),
		];
		return items.sort((a, b) => b.at.localeCompare(a.at));
	}

	saveGoal(goal: CareGoal | null, input: GoalInput) {
		const { api } = this.#workspace;
		return goal
			? api.careGoals.update(goal.id, goal.revision, input)
			: api.careGoals.create({ ...input, partyId: this.#partyId });
	}

	saveMedication(medication: Medication | null, input: MedicationInput) {
		const { api } = this.#workspace;
		return medication
			? api.medications.update(medication.id, medication.revision, input)
			: api.medications.create({ ...input, partyId: this.#partyId });
	}

	/** Stopped today: from now on it shows under «Abgesetzt». */
	stopMedication(medication: Medication) {
		return this.#workspace.api.medications.update(medication.id, medication.revision, { stoppedOn: this.#today });
	}

	saveLimits(limits: VitalLimitSet) {
		const { api } = this.#workspace;
		const current = this.resource.data?.limits;
		return current
			? api.vitalLimits.update(current.id, current.revision, { limits })
			: api.vitalLimits.create({ partyId: this.#partyId, limits });
	}

	addWound(input: WoundInput) {
		return this.#workspace.api.wounds.create({ ...input, partyId: this.#partyId, healedOn: null });
	}

	healWound(wound: Wound) {
		return this.#workspace.api.wounds.update(wound.id, wound.revision, { healedOn: this.#today });
	}

	addWoundEntry(input: WoundEntryInput, appointmentId: AppointmentId | null) {
		const userId = this.#workspace.session.user?.id;
		if (!userId) return Promise.resolve();
		return this.#workspace.api.woundEntries.create({
			...input,
			woundId: input.woundId as WoundId,
			partyId: this.#partyId,
			appointmentId,
			recordedAt: new Date().toISOString() as Timestamp,
			recordedBy: userId,
		});
	}

	addVital(values: VitalValues, note: string, appointmentId: AppointmentId | null) {
		const userId = this.#workspace.session.user?.id;
		if (!userId) return Promise.resolve();
		return this.#workspace.api.vitalSigns.create({
			...values,
			note,
			partyId: this.#partyId,
			appointmentId,
			measuredAt: new Date().toISOString() as Timestamp,
			measuredBy: userId,
		});
	}
}
