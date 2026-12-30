import type { Task } from '@clinks/domain/tasks';
import type { Defaulted, Json, SyncedRow, Timestamp } from './columns.ts';

export interface PlannerTables {
	planningRooms: { tenantId: string; state: Uint8Array; updatedAt: Timestamp };
	tasks: SyncedRow & {
		reportVisitId: Defaulted<string | null>;
		reportRecipientId: Defaulted<string | null>;
		title: string;
		description: string;
		status: string;
		priority: string;
		assigneeIds: Json<Task['assigneeIds']>;
		dueDate: string | null;
		labels: Json<Task['labels']>;
		sortOrder: number;
		partyId: string | null;
		checklist: Json<Task['checklist']>;
	};
}
