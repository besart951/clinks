import type { ObjectLockConfiguration, ObjectLockRetentionMode } from '@aws-sdk/client-s3';

type RequestedRetention = { Mode: ObjectLockRetentionMode; Days: number };

/** Enabling Object Lock alone leaves new uploads unprotected. The provisioner also verifies the requested policy. */
export function hasDefaultRetention(lock: ObjectLockConfiguration | undefined, requested?: RequestedRetention) {
	if (lock?.ObjectLockEnabled !== 'Enabled') return false;
	const rule = lock.Rule?.DefaultRetention;
	if (rule?.Mode !== 'GOVERNANCE' && rule?.Mode !== 'COMPLIANCE') return false;
	if (rule.Days !== undefined && rule.Years !== undefined) return false;
	const period = rule.Days ?? rule.Years;
	if (period === undefined || !Number.isSafeInteger(period) || period <= 0) return false;
	return !requested || (requested.Mode === rule.Mode && requested.Days === rule.Days);
}
