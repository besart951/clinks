import { emptyLibrarySettings, librarySettings, type LibrarySettings } from '@clinks/contracts/media-settings';
import { newId } from '@clinks/domain/ids';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { TableRequest } from '../../data/database.ts';
import type { MediaSettingsRepository } from '../../data/media/settings.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import type { MediaEditorialRepository } from '../../data/media/editorial.ts';

export function demoMediaSettings(
	db: TableRequest,
	ctx: RequestContext,
	editorial: Pick<MediaEditorialRepository, 'list'>,
): MediaSettingsRepository {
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
	const storage: MediaSettingsRepository['storage'] = async (scope, change) => {
		await request(scope);
		const { sources } = await editorial.list(scope);
		return db.request(() => {
			const { tenantId, actorId } = allowedCaller(ctx, 'settings.manage');
			if (!ctx.booked(scope) || !ctx.can(mediaPermission(scope, 'edit')))
				throw mockError(ctx, 'forbidden', 'error.forbidden');
			const rows = db.table('mediaSettings');
			let row = rows.find((r) => r.scope === scope && r.tenantId === tenantId);
			if (!row) {
				row = { id: newId<string>(), scope, tenantId, settings: emptyLibrarySettings() };
				rows.push(row);
			}
			const data = (row.storage ??= {
				active: 's3',
				available: { s3: true, postgres: true },
				versions: sources.map(({ id, title, assetId }) => ({
					id,
					title,
					assetId,
					source: 's3',
					originalBytes: null,
					captionBytes: 0,
					status: null,
					total: 0,
					completed: 0,
					files: [
						{ name: 'index.m3u8', s3: 135, postgres: null },
						{ name: 'poster.jpg', s3: 18361, postgres: null },
						{ name: 'low-00000.ts', s3: 328704, postgres: null },
					],
				})),
			});
			if (change) {
				if (change.id) {
					const v = data.versions.find((item) => item.id === change.id);
					if (!v) throw mockError(ctx, 'validation', 'error.validation');
					for (const f of v.files) f[change.target] = f[v.source];
					v.status = 'ready';
					v.completed = v.total = v.files.length;
				} else data.active = change.target;
				appendAudit(db, {
					tenantId,
					actorId,
					action: change.id ? 'media.copy.requested' : 'media.storage.changed',
					target: { kind: 'tenant', id: tenantId, label: scope },
				});
			}
			return structuredClone(data);
		}, ['mediaSettings', 'mediaEditorial', 'audit']);
	};
	return { storage, get: (scope) => request(scope), save: request };
}
