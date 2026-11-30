import type { LabelGroupId, LabelId } from '@clinks/domain/ids';
import type { ContactRole } from '@clinks/domain/contact-roles';
import type { Tx } from '@clinks/db/scope';

/** An option of the label catalog with what its group says about it. */
export interface LabelOption {
	id: LabelId;
	group: { id: LabelGroupId; multiple: boolean; role: ContactRole | null; archived: boolean };
	archived: boolean;
}

/** The options with these ids that the scope sees (RLS), each with its group. */
export async function labelOptions(tx: Tx, ids: readonly string[]): Promise<Map<LabelId, LabelOption>> {
	if (ids.length === 0) return new Map();
	const rows = await tx
		.selectFrom('contact_labels')
		.innerJoin('contact_label_groups', 'contact_label_groups.id', 'contact_labels.groupId')
		.select([
			'contact_labels.id',
			'contact_labels.archived',
			'contact_label_groups.id as groupId',
			'contact_label_groups.multiple',
			'contact_label_groups.role',
			'contact_label_groups.archived as groupArchived',
		])
		.where('contact_labels.id', 'in', [...new Set(ids)])
		.execute();
	return new Map(
		rows.map((row) => [
			row.id as LabelId,
			{
				id: row.id as LabelId,
				archived: row.archived,
				group: {
					id: row.groupId as LabelGroupId,
					multiple: row.multiple,
					role: row.role,
					archived: row.groupArchived,
				},
			},
		]),
	);
}
