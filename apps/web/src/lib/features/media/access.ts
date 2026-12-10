import { mediaPermission, mediaScopes, type MediaScope } from '@clinks/domain/media';
import type { ModuleKey, Permission } from '@clinks/domain/modules';

type Access = { can: (permission: Permission) => boolean; hasModule: (module: ModuleKey) => boolean };

/** What the person may do with the media of one area: work on contents, sell offers, or both. */
export interface MediaArea {
	scope: MediaScope;
	editorial: boolean;
	offers: boolean;
}

export function mediaAreas(session: Access): MediaArea[] {
	return mediaScopes
		.filter((scope) => session.hasModule(scope))
		.map((scope) => ({
			scope,
			editorial: session.can(mediaPermission(scope, 'edit')) || session.can(mediaPermission(scope, 'publish')),
			offers: session.can(mediaPermission(scope, 'sell')),
		}))
		.filter((area) => area.editorial || area.offers);
}

/** Where «Medien» in the navigation leads: the first contents or offers page the person may open. */
export function mediaHome(session: Access): string | null {
	const area = mediaAreas(session)[0];
	if (!area) return null;
	return area.editorial ? `/media/${area.scope}` : `/media/${area.scope}/offers`;
}
