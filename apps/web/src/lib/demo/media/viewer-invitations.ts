import { newId } from '@clinks/domain/ids';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { DemoRecords } from '../record-store.ts';
import { viewerLimits } from '@clinks/domain/media-access';

export type Invitation = { partyId: string; email: string; expires: number };
export type Profile = { viewerId: string; partyId: string | null };

export const viewerPrefix = (ctx: ViewerContext) => 'clinks.demo.media-viewer.' + ctx.tenantId + '.' + ctx.scope + '.';
export const mockProfile = (records: Pick<DemoRecords, 'read'>, ctx: ViewerContext, key: string) =>
	records.read<Profile | null>(viewerPrefix(ctx) + 'profile:' + key, null);
/** The staff repository calls this after authorizing the current patient, as it does in the API. */
export function issueMockViewerInvitation(
	records: DemoRecords,
	ctx: ViewerContext,
	partyId: string,
	email: string,
	now: number,
) {
	const base = viewerPrefix(ctx),
		token = newId<string>();
	const old = records.read<string | null>(base + 'patient:' + partyId, null);
	const invitation: Invitation = {
		partyId,
		email: email.toLowerCase().trim(),
		expires: now + viewerLimits.invitationMilliseconds,
	};
	const write: [string, string | Invitation | null][] = [
		[base + 'invite:' + token, invitation],
		[base + 'patient:' + partyId, token],
	];
	if (old) write.push([base + 'invite:' + old, null]);
	records.commit(...write);
	return token;
}
