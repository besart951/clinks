import { ApiError } from '../data/api-error.ts';
import type { WorkspaceCache } from '../data/database.ts';
import type { RequestContext } from '../data/repository.ts';
import { careAccess } from './care-services.ts';
import type { DemoRules } from './workspace-tables.ts';

/**
 * The demo's stand-in for the care record's RLS (0071) and API guard (apps/api care-record.ts): planners keep the
 * record, staff see that of the clients they visit and add vital signs and wound entries on their own visits.
 */
export function careRecordRules(db: WorkspaceCache, context: RequestContext) {
	const { plans, released, visitsClient, visit } = careAccess(db, context);
	const visible = (row: { partyId: string }) => plans() || visitsClient(row.partyId);
	const planner = () => context.can('spitex.write');
	const invalid = (field: string) =>
		new ApiError('validation', context.localize('error.validation'), { [field]: context.localize('error.validation') });
	/** Staff only on their own released visit of that client; planners on any visit of it, or none. */
	function onVisit(row: { partyId: string; appointmentId: string | null }, author: string) {
		if (planner()) {
			const own = row.appointmentId && visit(row.appointmentId);
			return !row.appointmentId || (!!own && own.partyId === row.partyId);
		}
		const own = visit(row.appointmentId);
		return (
			author === context.actorId() &&
			!!own &&
			own.kind === 'spitex' &&
			own.partyId === row.partyId &&
			own.assigneeId === context.actorId() &&
			released(own)
		);
	}
	const partyName = (partyId: string) => db.table('parties').find((row) => row.id === partyId)?.displayName ?? '';

	const vitalSigns: DemoRules<'vital_signs'> = { visible, allows: (row) => onVisit(row, row.measuredBy) };
	const woundEntries: DemoRules<'wound_entries'> = {
		visible,
		allows: (row) => onVisit(row, row.recordedBy),
		check: (_before, after) => {
			const wound = db.table('wounds').find((row) => row.id === after.woundId);
			if (!wound || wound.partyId !== after.partyId) throw invalid('woundId');
		},
	};
	return {
		spitex_notes: {
			label: (row) => row.date,
			check: (_before, row) => {
				if (!row.appointmentId) return;
				const linked = visit(row.appointmentId);
				if (!linked || linked.kind !== 'spitex' || linked.partyId !== row.partyId) throw invalid('appointmentId');
			},
		} satisfies DemoRules<'spitex_notes'>,
		care_goals: { visible, label: (row) => row.title } satisfies DemoRules<'care_goals'>,
		medications: { visible, label: (row) => row.name } satisfies DemoRules<'medications'>,
		vital_limits: { visible, label: (row) => partyName(row.partyId) } satisfies DemoRules<'vital_limits'>,
		wounds: { visible, label: (row) => row.location } satisfies DemoRules<'wounds'>,
		vital_signs: vitalSigns,
		wound_entries: woundEntries,
	};
}
