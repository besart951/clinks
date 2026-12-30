import {
	woundTrend,
	type Medication,
	type VitalSign,
	type Wound,
	type WoundEntry,
	type WoundTrend,
} from '@clinks/domain/care-record';
import type { ClinicalNote } from '@clinks/domain/physio';
import { type RecordData } from './record-data.ts';

export type WoundView = { wound: Wound; entries: WoundEntry[]; trend: WoundTrend };

export type TimelineItem =
	| { kind: 'note'; at: string; note: ClinicalNote }
	| { kind: 'vital'; at: string; vital: VitalSign }
	| { kind: 'medication_started' | 'medication_stopped'; at: string; medication: Medication }
	| { kind: 'wound'; at: string; entry: WoundEntry; wound: Wound | undefined };

export function currentWounds(wounds: readonly Wound[], entries: readonly WoundEntry[]): WoundView[] {
	const byWound = Map.groupBy(entries, (entry) => entry.woundId);
	return wounds
		.filter((wound) => wound.healedOn === null)
		.map((wound) => {
			const own = (byWound.get(wound.id) ?? []).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
			return { wound, entries: own, trend: woundTrend(own) };
		});
}

export function recordTimeline(
	data: Pick<RecordData, 'notes' | 'vitals' | 'medications' | 'entries' | 'wounds'>,
): TimelineItem[] {
	const wounds = new Map(data.wounds.map((w) => [w.id, w]));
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
			wound: wounds.get(entry.woundId),
		})),
	];
	return items.sort((a, b) => b.at.localeCompare(a.at));
}
