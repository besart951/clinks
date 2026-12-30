import { currentCaller, sameCaller, type CallerIdentity } from '../data/session-scope.ts';
import { WorkspaceCache, type CacheOptions } from '../data/database.ts';
import type { NetworkConditions } from '../data/network.svelte.ts';
import { ApiError } from '../data/api-error.ts';

interface DatabaseOptions extends CacheOptions {
	conditions: () => NetworkConditions;
	/** Public demo links have no signed-in session. */
	context?: CallerIdentity;
	random?: () => number;
	sleep?: (milliseconds: number) => Promise<void>;
}
function defaultSleep(milliseconds: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}
/** The demo's database: every request waits like a network would, and fails when the simulation says so. */
export function mockDatabase(options: DatabaseOptions): WorkspaceCache {
	return new WorkspaceCache(options, undefined, async (_changed, proceed, scope) => {
		const context = scope === 'workspace' ? options.context : undefined;
		const expected = context ? currentCaller(context) : null;
		const conditions = options.conditions();
		const random = options.random ?? Math.random;
		const latency = conditions.minLatency + random() * Math.max(conditions.maxLatency - conditions.minLatency, 0);
		await (options.sleep ?? defaultSleep)(latency);
		if (context && expected && !sameCaller(context, expected))
			throw new ApiError('unauthorized', options.localize('error.unauthorized'));
		if (conditions.offline) throw new ApiError('offline', options.localize('error.ws.offline'));
		if (random() < conditions.failureRate) throw new ApiError('internal', options.localize('error.internal'));
		return proceed();
	});
}
