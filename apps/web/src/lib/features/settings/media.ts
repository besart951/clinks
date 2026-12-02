import { mediaScopes, mediaPermission } from '@clinks/domain/media';
import type { Workspace } from '#lib/workspace.svelte';
export function configurableMediaScopes(workspace: Workspace) {
	return mediaScopes.filter(
		(scope) =>
			workspace.session.hasModule(scope) &&
			workspace.session.can('settings.manage') &&
			workspace.session.can(mediaPermission(scope, 'edit')),
	);
}
