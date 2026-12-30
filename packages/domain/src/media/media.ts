import type { ModuleKey, Permission } from '../access/modules.ts';

export const mediaScopes = ['physio', 'spitex'] as const;
export type MediaScope = (typeof mediaScopes)[number];
export const mediaActions = ['edit', 'publish', 'assign', 'sell'] as const;
export type MediaAction = (typeof mediaActions)[number];

export const mediaProfiles = {
	physio: { module: 'physio', recipient: 'patient', fields: ['bodyRegion', 'equipment', 'exerciseGoal'] },
	spitex: { module: 'spitex', recipient: 'teamMember', fields: ['trainingTopic', 'audience'] },
} as const satisfies Record<MediaScope, { module: ModuleKey; recipient: string; fields: readonly string[] }>;

export function isMediaScope(value: unknown): value is MediaScope {
	return mediaScopes.some((scope) => scope === value);
}

export function mediaPermission(scope: MediaScope, action: MediaAction): Permission {
	return `${scope}.media.${action}`;
}
