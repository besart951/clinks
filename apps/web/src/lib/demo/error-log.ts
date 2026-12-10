import type { ClientErrorGroup, ErrorLog } from '../data/error-log.ts';
import { errorReporter } from '../data/error-log.ts';
import { newId } from '@clinks/domain/ids';

/** The demo's error log: kept in memory for this start of the app and grouped as the API groups it. */
export function demoErrorLog(version: string): ErrorLog {
	const groups: ClientErrorGroup[] = [];
	return {
		report: errorReporter(async (report) => {
			const now = new Date().toISOString();
			const known = groups.find((group) => group.message === report.message);
			if (known) Object.assign(known, { count: known.count + 1, lastSeenAt: now, path: report.path ?? '' });
			else
				groups.unshift({
					id: newId<string>(),
					message: report.message,
					stack: report.stack ?? '',
					path: report.path ?? '',
					version,
					userAgent: globalThis.navigator?.userAgent ?? '',
					count: 1,
					firstSeenAt: now,
					lastSeenAt: now,
				});
		}, version),
		list: async () => structuredClone(groups),
	};
}
