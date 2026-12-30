import { asTenantSystem } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { readRendition } from './stores.ts';
import { editorialSources, noEditorialRecord } from './editorial-reads.ts';
import { editorialScope } from './editorial-scope.ts';

type Dependencies = Pick<Services, 'db' | 'mediaPostgres' | 'mediaStorage'>;

/** Recheck the editor's scope and the block on every playlist and segment request. */
export async function previewSource(
	s: Dependencies,
	claims: AccessClaims,
	scope: MediaScope,
	id: string,
	file: string,
) {
	const result = await editorialScope(s, claims, scope, 'read', async (tx, actor) => {
		const { tenantId } = actor;
		const source = await editorialSources(tx, tenantId, scope)
			.leftJoin('mediaEditorialAssets as a', 'a.id', 'v.assetId')
			.where('v.id', '=', id)
			.where((eb) => eb.or([eb('a.blocked', '=', false), eb('a.id', 'is', null)]))
			.executeTakeFirst();
		if (!source) throw noEditorialRecord();
		const { rows } = await asTenantSystem(tx, actor, (system) =>
			sql<{ prefix: string; provider: string; mirrored: boolean }>`
 select s.provider_ref as prefix,s.provider,
 exists(select from auth.media_copies c where c.id=s.id and c.status='ready') as mirrored
 from auth.media_sources s where s.tenant_id=${tenantId} and s.scope=${scope} and s.id=${id}
 and s.provider in ('ch-s3-hls','ch-postgres-hls')`.execute(system),
		);
		if (!rows[0]) throw noEditorialRecord();
		return { ctx: { tenantId, scope }, store: rows[0] };
	});
	return readRendition(s, result.ctx, result.store, result.store.prefix + file);
}
