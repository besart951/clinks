import {
	type CareGoal,
	type Medication,
	type VitalLimits,
	type VitalSign,
	type Wound,
	type WoundEntry,
} from '@clinks/domain/care-record';
import type { StoredDocument } from '@clinks/domain/documents';
import type { PartyId } from '@clinks/domain/ids';
import type { ClinicalNote } from '@clinks/domain/physio';
import type { Workspace } from '../../workspace-context.ts';
import { type ListQueries } from '../../data/workspace-api.ts';

export type RecordData = {
	goals: CareGoal[];
	medications: Medication[];
	limits: VitalLimits | null;
	vitals: VitalSign[];
	wounds: Wound[];
	entries: WoundEntry[];
	notes: ClinicalNote[];
	photos: StoredDocument[];
};

export type ChartQueries = {
	readonly api: ListQueries<
		'careGoals' | 'documents' | 'medications' | 'spitexNotes' | 'vitalLimits' | 'vitalSigns' | 'woundEntries' | 'wounds'
	>;
	readonly session: Pick<Workspace['session'], 'can'>;
};

export const recordTables = [
	'careGoals',
	'medications',
	'vitalLimits',
	'vitalSigns',
	'wounds',
	'woundEntries',
	'notes',
	'documents',
] as const;

export async function loadRecord({ api, session }: ChartQueries, partyId: PartyId): Promise<RecordData> {
	const ofParty = <Row extends { partyId: PartyId }>(row: Row) => row.partyId === partyId;
	const plans = session.can('spitex.read');
	const [goals, medications, limits, vitals, wounds, entries, notes, photos] = await Promise.all([
		api.careGoals.list(ofParty),
		api.medications.list(ofParty),
		api.vitalLimits.list(ofParty),
		api.vitalSigns.list(ofParty),
		api.wounds.list(ofParty),
		api.woundEntries.list(ofParty),
		plans ? api.spitexNotes.list((row) => row.partyId === partyId && row.kind === 'spitex') : [],
		plans && session.can('documents.read')
			? api.documents.list(
					(row) =>
						row.mimeType.startsWith('image/') &&
						row.targets.some((target) => target.kind === 'party' && target.id === partyId),
				)
			: [],
	]);
	return { goals, medications, limits: limits[0] ?? null, vitals, wounds, entries, notes, photos };
}
