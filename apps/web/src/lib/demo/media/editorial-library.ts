import { type EditorialKind, type EditorialRecord } from '@clinks/contracts/media-editorial';
import { newId } from '@clinks/domain/ids';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { TableReader, Tables } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';

export function editorialAccess(db: TableReader, ctx: RequestContext) {
	function library(scope: MediaScope, action: 'edit' | 'publish' | 'read', initialize = false) {
		const { tenantId } = allowedCaller(
			ctx,
			mediaPermission(
				scope,
				action === 'read' ? (ctx.can(mediaPermission(scope, 'edit')) ? 'edit' : 'publish') : action,
			),
		);
		if (!ctx.booked(scope)) throw mockError(ctx, 'forbidden', 'error.forbidden');
		const stored = db.table('mediaEditorial').find((r) => r.tenantId === tenantId && r.scope === scope);
		const settings = db.table('mediaSettings').find((r) => r.tenantId === tenantId && r.scope === scope)?.settings;
		const meta = { categories: settings?.categories ?? [], publicCatalog: settings?.publicCatalog ?? false };
		if (stored) return { ...stored, ...meta };
		if (!initialize) missing();
		const id = newId<string>();
		const sources = [
			{
				id: newId<string>(),
				assetId: newId<string>(),
				scope,
				title: ctx.localize('ui.ws.editorial.example.' + scope),
				language: 'de-CH',
				durationSeconds: 62,
			},
		];
		const initial: Tables['mediaEditorial'] = {
			id,
			tenantId,
			scope,
			records: [],
			published: [],
			sources,
		};
		db.table('mediaEditorial').push(initial);
		return { ...initial, ...meta };
	}
	function invalid(): never {
		throw mockError(ctx, 'validation', 'error.validation');
	}
	function missing(): never {
		throw mockError(ctx, 'not_found', 'error.ws.not_found');
	}
	function record(rows: EditorialRecord[], kind: EditorialKind, id: string, revision?: number) {
		const current = rows.find((r) => r.kind === kind && r.id === id);
		if (!current) missing();
		if (revision !== undefined && current.revision !== revision) throw mockError(ctx, 'conflict', 'error.conflict');
		return current;
	}
	function editable(rows: EditorialRecord[], kind: EditorialKind, id: string, revision: number) {
		const current = rows.find((r) => r.kind === kind && r.id === id);
		if ((current?.revision ?? 0) !== revision) throw mockError(ctx, 'conflict', 'error.conflict');
		return current;
	}
	return { library, invalid, editable, record, missing };
}
export type EditorialLibrary = ReturnType<ReturnType<typeof editorialAccess>['library']>;
