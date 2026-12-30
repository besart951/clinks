import type { FilesOpenedInput, RecordFile } from '@clinks/contracts/record-access';
import type { PartyId } from '@clinks/domain/ids';
import type { Preferences } from '../platform/types.ts';
import { ApiError } from './api-error.ts';
import type { ApiRequests } from './http.ts';
import type { RequestContext } from './repository.ts';

export type { RecordFile };

/**
 * The access log of files with health data. Screens tell it that a patient's or client's file was opened; it never
 * makes them wait or fail.
 */
export interface RecordAccessLog {
	opened(partyId: PartyId, file: RecordFile): void;
}

type Opening = FilesOpenedInput['entries'][number];

/** The API notes one entry per person and file in this time; nothing is gained by reporting more often. */
export const repeatWindow = 30 * 60_000;
/** What one request takes, and how many openings a device keeps while it cannot reach the API. */
const batch = 50;
const kept = 200;

/** Whether the same person reported this file within the repeat window already. */
export function reportedLately(last: Map<string, number>, key: string, now: number): boolean {
	const before = last.get(key);
	if (before !== undefined && now - before < repeatWindow) return true;
	last.set(key, now);
	return false;
}

/**
 * Reports openings to the API. The app reads files from its local database, also offline: openings wait on the
 * device, per person, and go out with the next one once the API answers.
 */
export function remoteRecordAccess(
	api: ApiRequests,
	context: RequestContext,
	preferences: Preferences,
): RecordAccessLog {
	const last = new Map<string, number>();
	const slot = (userId: string) => 'clinks.recordAccess.pending.' + userId;
	let sending = false;

	async function send(userId: string) {
		if (sending) return;
		sending = true;
		try {
			for (;;) {
				const entries = preferences.read<Opening[]>(slot(userId), []).slice(0, batch);
				if (!entries.length) return;
				await api.request('POST', '/parties/opened', { entries });
				// Openings noted meanwhile were added behind the ones just sent.
				preferences.write(slot(userId), preferences.read<Opening[]>(slot(userId), []).slice(entries.length));
			}
		} catch (error) {
			// Offline: they stay for the next try. Anything else the API will refuse again, so they are dropped.
			if (!(error instanceof ApiError) || error.code !== 'offline') preferences.remove(slot(userId));
		} finally {
			sending = false;
		}
	}

	return {
		opened(partyId, file) {
			const userId = context.actorId();
			const now = Date.now();
			if (!userId || reportedLately(last, userId + ':' + partyId, now)) return;
			const pending = preferences.read<Opening[]>(slot(userId), []);
			pending.push({ partyId, file, openedAt: new Date(now).toISOString() });
			preferences.write(slot(userId), pending.slice(-kept));
			void send(userId);
		},
	};
}
