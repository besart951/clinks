import type { Appointment } from '@clinks/domain/appointments';
import type { Patchable } from '@clinks/contracts/repository';
import type { Workspace } from '../../workspace-context.ts';
import { ApiError } from '../../data/api-error.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { changedFields, type AppointmentEdit, type SchedulePatch } from './appointment-edits.ts';

type WriteContext = ScopedSource &
	Pick<Workspace, 'run'> & {
		readonly api: { appointments: Patchable<Appointment, SchedulePatch> };
	};

function notice(edit: AppointmentEdit, title: string) {
	const successParams = { title };
	switch (edit.kind) {
		case 'move':
			return { success: 'ui.ws.calendar.moved', successParams };
		case 'resize':
			return { success: 'ui.ws.calendar.retimed', successParams };
		case 'board':
			return { success: 'ui.ws.calendar.moved_to', successParams: { title, column: edit.column } };
		case 'assign':
			return {
				success:
					edit.patch.assigneeId === null
						? 'ui.ws.spitex.unassigned'
						: edit.outside
							? 'ui.ws.spitex.assigned_outside'
							: 'ui.ws.spitex.assigned',
				successParams,
			};
	}
}

/** Capture the editor's session once. Pending writes and undo notifications can outlive its page. */
export function appointmentWriter(source: WriteContext, label: (row: Appointment) => string) {
	const scope = sessionScope(source);
	const api = source.api.appointments;
	return (row: Appointment, edit: AppointmentEdit) => {
		const patch: SchedulePatch = edit.patch;
		const fields = changedFields(row, patch);
		const undo = async () => {
			scope.check();
			const current = await api.get(row.id);
			scope.check();
			if (current.tenantId !== scope.tenantId || fields.some((field) => current[field] !== patch[field]))
				throw new ApiError('conflict', source.t('error.conflict'));
			const previous = Object.fromEntries(fields.map((field) => [field, row[field]]));
			return api.update(row.id, current.revision, previous);
		};
		return source.run(
			async () => {
				scope.check();
				if (row.tenantId !== scope.tenantId) throw new ApiError('unauthorized', source.t('error.unauthorized'));
				return api.update(row.id, row.revision, patch);
			},
			{ ...notice(edit, label(row)), ...(edit.kind === 'assign' ? {} : { undo }) },
		);
	};
}
