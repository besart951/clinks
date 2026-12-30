import { sql } from 'kysely';
import { emptyLibrarySettings, type LibrarySettings } from '@clinks/contracts/media-settings';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission, withPermission } from '../permissions.ts';

const fields = [
	'revision',
	'displayName',
	'internalLibrary',
	'publicCatalog',
	'personalAssignments',
	'sales',
	'minDays',
	'defaultDays',
	'maxDays',
] as const;
export async function readLibrarySettings(tx: Tx, tenantId: string, scope: MediaScope): Promise<LibrarySettings> {
	const record = await tx
		.selectFrom('mediaLibrarySettings')
		.select(fields)
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirst();
	if (!record) return emptyLibrarySettings();
	const categories = await tx
		.selectFrom('mediaCategories')
		.select(['id', 'name', 'filterable', 'archived'])
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.orderBy('position')
		.orderBy('id')
		.execute();
	return { ...record, categories };
}
export function manageLibrarySettings(
	services: Pick<Services, 'db' | 'now'>,
	claims: AccessClaims,
	scope: MediaScope,
	caller: Caller,
	input?: LibrarySettings,
) {
	return withPermission(services.db, claims, mediaPermission(scope, 'edit'), async (tx, { tenantId, userId }) => {
		await requirePermission(tx, tenantId, userId, 'settings.manage');
		// All changes to one library are serialized, including the very first save.
		const library = await tx
			.selectFrom('mediaLibraries')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.executeTakeFirst();
		if (!library) throw new ApiError(404, 'error.ws.not_found');
		const lock = input ? sql`pg_advisory_xact_lock` : sql`pg_advisory_xact_lock_shared`;
		await sql`select ${lock}(hashtextextended(${'media-settings:' + library.id},0))`.execute(tx);
		const before = await readLibrarySettings(tx, tenantId, scope);
		if (!input) return before;
		if (before.revision !== input.revision) throw new ApiError(409, 'error.conflict');
		const { categories, revision, ...values } = input;
		const byId = new Map(before.categories.map((c, i) => [c.id, { ...c, position: i }]));
		const submitted = new Set(categories.map((c) => c.id));
		if (before.categories.some((c) => !submitted.has(c.id))) throw new ApiError(400, 'error.validation');
		const next = revision + 1;
		if (revision === 0) {
			await tx
				.insertInto('mediaLibrarySettings')
				.values({ id: library.id, tenantId, scope, ...values, revision: next })
				.execute();
		} else {
			await tx
				.updateTable('mediaLibrarySettings')
				.set({ ...values, revision: next, updatedAt: services.now() })
				.where('id', '=', library.id)
				.execute();
		}
		for (const [position, c] of categories.entries()) {
			const prior = byId.get(c.id);
			if (!prior) {
				const inserted = await tx
					.insertInto('mediaCategories')
					.values({ ...c, position, tenantId, scope })
					.onConflict((o) => o.column('id').doNothing())
					.returning('id')
					.executeTakeFirst();
				if (!inserted) throw new ApiError(409, 'error.conflict');
			} else if (
				prior.position !== position ||
				prior.name !== c.name ||
				prior.archived !== c.archived ||
				prior.filterable !== c.filterable
			) {
				await tx
					.updateTable('mediaCategories')
					.set((eb) => ({
						name: c.name,
						archived: c.archived,
						filterable: c.filterable,
						position,
						updatedAt: services.now(),
						revision: eb('revision', '+', 1),
					}))
					.where('id', '=', c.id)
					.execute();
			}
		}
		await audit(
			tx,
			{
				tenantId,
				actorId: userId,
				action: 'media.settings.updated',
				target: library.id,
				meta: { scope, revision: next },
			},
			caller,
		);
		return { ...input, revision: next };
	});
}
