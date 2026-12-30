import { mediaScopes, mediaPermission } from '@clinks/domain/media';
import type { Workspace } from '#lib/workspace-context.ts';

type MediaContext = {
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
};
export function configurableMediaScopes(workspace: MediaContext) {
	return mediaScopes.filter(
		(scope) =>
			workspace.session.hasModule(scope) &&
			workspace.session.can('settings.manage') &&
			workspace.session.can(mediaPermission(scope, 'edit')),
	);
}
