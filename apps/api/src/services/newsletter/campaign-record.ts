import { type Tx } from '@clinks/db/scope';
import type { LabelId } from '@clinks/domain/ids';
import { campaignStatuses, type CampaignStatus } from '@clinks/domain/mail';

export interface StoredCampaign {
	id: string;
	subject: string;
	previewText: string;
	body: string;
	audienceLabels: LabelId[];
	status: CampaignStatus;
	submittedBy: string | null;
}

export async function findCampaign(tx: Tx, id: string, lock: boolean): Promise<StoredCampaign | undefined> {
	let query = tx
		.selectFrom('campaigns')
		.select(['id', 'subject', 'previewText', 'body', 'audienceLabels', 'status', 'submittedBy'])
		.where('id', '=', id);
	if (lock) query = query.forUpdate();
	const row = await query.executeTakeFirst();
	if (!row) return undefined;
	// The status column is text in the schema: only a known status passes.
	const status = campaignStatuses.find((entry) => entry === row.status);
	if (!status) throw new Error(`Unknown campaign status «${row.status}»`);
	return { ...row, audienceLabels: row.audienceLabels ?? [], status };
}
