export const grantSources = ['personal', 'paid'] as const;
export type GrantSource = (typeof grantSources)[number];
export type MediaAccess = { allowed: false } | { allowed: true; validUntil: Date | null };

export interface PublishedMedia {
	blocked: boolean;
	free: boolean;
	personal: boolean;
	paid: boolean;
}
export type MediaGrantWindow = { source: GrantSource; startsAt: Date; endsAt: Date; revokedAt: Date | null };

/** Each verified source independently covers the exact requested version. Longest active access wins. */
export function decideMediaAccess(
	media: PublishedMedia | null,
	publicCatalog: boolean,
	grants: readonly MediaGrantWindow[],
	now: Date,
): MediaAccess {
	if (!media || media.blocked) return { allowed: false };
	if (publicCatalog && media.free) return { allowed: true, validUntil: null };
	let until = 0;
	for (const grant of grants) {
		if (grant.revokedAt || !media[grant.source] || now < grant.startsAt || now >= grant.endsAt) continue;
		until = Math.max(until, grant.endsAt.getTime());
	}
	return until ? { allowed: true, validUntil: new Date(until) } : { allowed: false };
}

/** Limits for an invited viewer, separate from workspace sign-in and playback grants. */
export const viewerLimits = {
	codeAttempts: 5,
	codeMilliseconds: 10 * 60_000,
	invitationMilliseconds: 24 * 3_600_000,
	sessionSeconds: 8 * 60 * 60,
} as const;
