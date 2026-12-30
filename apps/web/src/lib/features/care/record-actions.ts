import type { Draft } from '@clinks/contracts/repository';
import {
	type CareGoal,
	type Medication,
	type VitalLimits,
	type VitalLimitSet,
	type VitalValues,
	type Wound,
	type WoundEntry,
} from '@clinks/domain/care-record';
import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import type { Timestamp } from '@clinks/domain/records';
import type { Workspace } from '../../workspace-context.ts';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { ApiError } from '../../data/api-error.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { type WorkspaceApi } from '../../data/workspace-api.ts';
import { tenantZone } from '../../state/tenant-day.svelte.ts';

export type GoalInput = Pick<CareGoal, 'title' | 'measures' | 'status' | 'note'>;
export type MedicationInput = Omit<Draft<Medication>, 'partyId'>;
export type WoundInput = Pick<Wound, 'location' | 'kind' | 'since'>;
export type WoundEntryInput = Pick<
	WoundEntry,
	'woundId' | 'lengthMm' | 'widthMm' | 'condition' | 'material' | 'changeEveryDays' | 'photoDocumentId'
>;

type Mutable = 'careGoals' | 'medications' | 'wounds' | 'vitalLimits';
type Capture = 'woundEntries' | 'vitalSigns';
export type RecordWrites = ScopedSource & {
	readonly api: { [K in Mutable]: Pick<WorkspaceApi[K], 'create' | 'update'> } & {
		[K in Capture]: Pick<WorkspaceApi[K], 'create'>;
	};
	readonly session: Pick<Workspace['session'], 'tenant'>;
};

/** Local edits must still belong to the client and session that opened this record. */
export function recordActions(
	source: RecordWrites,
	partyId: PartyId,
	scope: ReturnType<typeof sessionScope>,
	currentLimits: () => VitalLimits | null,
	now: () => Date = () => new Date(),
) {
	const { api } = source;
	const day = () => calendarDateIn(now().toISOString(), tenantZone(source.session));
	const instant = () => now().toISOString() as Timestamp;
	type ClientRow = Pick<CareGoal, 'partyId' | 'tenantId'>;

	async function write<T>(row: ClientRow | null, save: () => Promise<T>) {
		scope.check();
		if (row && (row.partyId !== partyId || row.tenantId !== scope.tenantId)) {
			throw new ApiError('conflict', source.t('error.conflict'));
		}
		const result = await save();
		scope.check();
		return result;
	}
	return {
		saveGoal(goal: CareGoal | null, input: GoalInput) {
			return write(goal, () =>
				goal ? api.careGoals.update(goal.id, goal.revision, input) : api.careGoals.create({ ...input, partyId }),
			);
		},
		saveMedication(medication: Medication | null, input: MedicationInput) {
			return write(medication, () =>
				medication
					? api.medications.update(medication.id, medication.revision, input)
					: api.medications.create({ ...input, partyId }),
			);
		},
		stopMedication(medication: Medication) {
			return write(medication, () => api.medications.update(medication.id, medication.revision, { stoppedOn: day() }));
		},
		saveLimits(limits: VitalLimitSet) {
			const current = currentLimits();
			return write(current, () =>
				current
					? api.vitalLimits.update(current.id, current.revision, { limits })
					: api.vitalLimits.create({ partyId, limits }),
			);
		},
		addWound(input: WoundInput) {
			return write(null, () => api.wounds.create({ ...input, partyId, healedOn: null }));
		},
		healWound(wound: Wound) {
			return write(wound, () => api.wounds.update(wound.id, wound.revision, { healedOn: day() }));
		},
		addWoundEntry(input: WoundEntryInput, appointmentId: AppointmentId | null) {
			return write(null, () =>
				api.woundEntries.create({ ...input, partyId, appointmentId, recordedAt: instant(), recordedBy: scope.userId }),
			);
		},
		addVital(values: VitalValues, note: string, appointmentId: AppointmentId | null) {
			return write(null, () =>
				api.vitalSigns.create({
					...values,
					note,
					partyId,
					appointmentId,
					measuredAt: instant(),
					measuredBy: scope.userId,
				}),
			);
		},
	};
}
