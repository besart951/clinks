import { emptyLibrarySettings, librarySettings, type LibrarySettings } from '@clinks/contracts/media-settings';
import { newId } from '@clinks/domain/ids';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';
import type { WorkspaceCache } from './database.ts';
import { allowedCaller, appendAudit, mockError, type RequestContext } from './repository.ts';

export interface MediaSettingsRepository {
	get(scope: MediaScope): Promise<LibrarySettings>;
	save(scope: MediaScope, input: LibrarySettings): Promise<LibrarySettings>;
}

export function mediaSettingsRepository(
	api: ApiClient | null,
	db: WorkspaceCache,
	ctx: RequestContext,
): MediaSettingsRepository {
	if (api)
		return {
			get: (scope) => api.request('GET', '/media/' + scope + '/settings'),
			save: (scope, input) => api.request('PUT', '/media/' + scope + '/settings', input),
		};
	function request(scope: MediaScope, input?: LibrarySettings) {
		return db.request(
			() => {
				const { tenantId, actorId } = allowedCaller(ctx, 'settings.manage');
				if (!ctx.booked(scope) || !ctx.can(mediaPermission(scope, 'edit')))
					throw mockError(ctx, 'forbidden', 'error.forbidden');
				const all = db.table('mediaSettings');
				const stored = all.find((r) => r.tenantId === tenantId && r.scope === scope);
				const current = stored?.settings ?? emptyLibrarySettings();
				if (!input) return current;
				const parsed = librarySettings.safeParse(input);
				if (!parsed.success) throw mockError(ctx, 'validation', 'error.validation');
				if (input.revision !== current.revision) throw mockError(ctx, 'conflict', 'error.conflict');
				const ids = new Set(input.categories.map((c) => c.id));
				if (current.categories.some((c) => !ids.has(c.id))) throw mockError(ctx, 'validation', 'error.validation');
				if (all.some((row) => row !== stored && row.settings.categories.some((c) => ids.has(c.id))))
					throw mockError(ctx, 'conflict', 'error.conflict');
				const updated = { ...parsed.data, revision: current.revision + 1 };
				if (stored) stored.settings = updated;
				else all.push({ id: newId<string>(), tenantId, scope, settings: updated });
				appendAudit(db, {
					tenantId,
					actorId,
					action: 'media.settings.updated',
					target: { kind: 'tenant', id: tenantId, label: scope },
				});
				return updated;
			},
			input ? ['mediaSettings', 'audit'] : [],
		);
	}
	return { get: (scope) => request(scope), save: request };
}
