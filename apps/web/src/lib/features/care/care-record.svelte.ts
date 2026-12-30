import {
	type CareGoal,
	type Medication,
	type VitalField,
	type VitalLimitSet,
	type VitalSign,
	type VitalValues,
	type VitalWarning,
	type WoundEntry,
	careGoalStatuses,
	isActiveMedication,
	medicationHandlings,
	vitalFields,
	vitalWarnings,
} from '@clinks/domain/care-record';
import type { StoredDocument } from '@clinks/domain/documents';
import type { PartyId } from '@clinks/domain/ids';
import type { Timestamp } from '@clinks/domain/records';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { sessionScope } from '../../data/session-scope.ts';
import { TenantDay } from '../../state/tenant-day.svelte.ts';
import { type RecordWrites, recordActions } from './record-actions.ts';
import { type ChartQueries, type RecordData, loadRecord, recordTables } from './record-data.ts';
import { type TimelineItem, type WoundView, currentWounds, recordTimeline } from './record-timeline.ts';

type CareRecordContext = ChartQueries & RecordWrites & Pick<Workspace, 'changes'>;

/** A mounted record owns its data subscription, the local service day and the actions for one client. */
export class CareRecord {
	readonly resource: Resource<RecordData>;
	readonly day: TenantDay;
	readonly actions: ReturnType<typeof recordActions>;
	readonly #session: ChartQueries['session'];

	constructor(workspace: CareRecordContext, partyId: PartyId) {
		const scope = sessionScope(workspace);
		this.#session = workspace.session;
		this.day = new TenantDay(workspace.session);
		this.resource = new Resource(workspace.changes, recordTables, async () => {
			scope.check();
			const data = await loadRecord(workspace, partyId);
			scope.check();
			return data;
		});
		this.actions = recordActions(workspace, partyId, scope, () => this.resource.data?.limits ?? null);
	}

	connect() {
		const disconnectDay = this.day.connect();
		const disconnectData = this.resource.connect();
		return () => {
			disconnectDay();
			disconnectData();
		};
	}

	get canWrite() {
		return this.#session.can('spitex.write');
	}

	get goals(): CareGoal[] {
		const order = (goal: CareGoal) => careGoalStatuses.indexOf(goal.status);
		return (this.resource.data?.goals ?? []).toSorted((a, b) => order(a) - order(b) || a.title.localeCompare(b.title));
	}

	get medications(): Medication[] {
		return (this.resource.data?.medications ?? [])
			.filter((m) => isActiveMedication(m, this.day.value))
			.sort((a, b) => medicationHandlings.indexOf(a.handling) - medicationHandlings.indexOf(b.handling));
	}

	get stopped(): Medication[] {
		return (this.resource.data?.medications ?? [])
			.filter((m) => m.stoppedOn !== null && m.stoppedOn <= this.day.value)
			.sort((a, b) => (b.stoppedOn ?? '').localeCompare(a.stoppedOn ?? ''));
	}

	get limits(): VitalLimitSet {
		return this.resource.data?.limits?.limits ?? {};
	}

	/** Newest first. */
	get vitals(): VitalSign[] {
		return (this.resource.data?.vitals ?? []).toSorted((a, b) => b.measuredAt.localeCompare(a.measuredAt));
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
		const data = this.resource.data;
		return data ? currentWounds(data.wounds, data.entries) : [];
	}
	get photos(): StoredDocument[] {
		return this.resource.data?.photos ?? [];
	}

	photo(entry: WoundEntry): StoredDocument | undefined {
		return entry.photoDocumentId ? this.photos.find((doc) => doc.id === entry.photoDocumentId) : undefined;
	}

	get timeline(): TimelineItem[] {
		const data = this.resource.data;
		return data ? recordTimeline(data) : [];
	}
}
