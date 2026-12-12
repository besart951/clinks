import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { sql } from 'kysely';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { StorageInventory, StorageTarget } from '@clinks/contracts/media-settings';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import type { Services, Caller } from '../context.ts';
import { requirePermission, withPermission } from '../permissions.ts';
import { activeTarget, selectStore, unavailable, type Area } from './stores.ts';

type Version = StorageInventory['versions'][number];
type Source = Omit<Version, 'files'> & { prefix: string };

async function sources(tx: Tx, a: Area) {
	return (
		await sql<Source>`select v.id,v.asset_id,v.title,s.provider_ref as prefix,
 case when s.provider='ch-s3-hls' then 's3' else 'postgres' end as source,
 case when not u.original_removed then u.size_bytes end as original_bytes,
 coalesce((select sum(octet_length(p.details->>'captions')) from media_version_publications p where p.source_version_id=v.id),0)::integer as caption_bytes,
 c.status,coalesce(c.completed,0) as completed,coalesce(c.total,0) as total
 from media_versions v join auth.media_sources s on s.id=v.id
 left join auth.media_uploads u on u.id=v.id
 left join auth.media_copies c on c.id=v.id
 where v.tenant_id=${a.tenantId} and v.scope=${a.scope} and s.provider in ('ch-s3-hls','ch-postgres-hls') order by v.created_at desc`.execute(
			tx,
		)
	).rows;
}
async function inspect(
	s: Services,
	a: Area,
	rows: Source[],
	active: StorageTarget,
	available: StorageInventory['available'],
) {
	const versions: Version[] = [];
	for (const { prefix, ...row } of rows) {
		const files = new Map<string, Version['files'][number]>();
		for (const target of ['postgres', 's3'] as const) {
			if (!available[target] || (target !== row.source && !row.status)) continue;
			try {
				for (const item of await selectStore(s, a, target).list(prefix)) {
					const file = files.get(item.name) ?? { name: item.name, postgres: null, s3: null };
					file[target] = item.size;
					files.set(item.name, file);
				}
			} catch {
				available[target] = false;
			}
		}
		versions.push({ ...row, files: [...files.values()] });
	}
	return { active, available, versions };
}
async function canUseS3(s: Services) {
	const store = s.mediaStorage;
	if (!store) return false;
	try {
		await store.client.send(new HeadBucketCommand({ Bucket: store.bucket }), {
			abortSignal: AbortSignal.timeout(4000),
		});
		return true;
	} catch {
		return false;
	}
}
export async function manageStorage(
	s: Services,
	claims: AccessClaims,
	scope: MediaScope,
	caller: Caller,
	input?: { target: StorageTarget; id?: string },
) {
	const data = await withPermission(s.db, claims, mediaPermission(scope, 'edit'), async (tx, actor) => {
		const { tenantId, userId } = actor;
		await requirePermission(tx, tenantId, userId, 'settings.manage');
		const area = { tenantId, scope };
		const available = { postgres: !!s.mediaPostgres, s3: await canUseS3(s) };
		const rows = await asTenantSystem(tx, actor, (inner) => sources(inner, area));
		if (input) {
			const { target, id } = input;
			if (!available[target]) throw unavailable();
			if (id) {
				const row = rows.find((v) => v.id === id);
				if (!row) throw new ApiError(404, 'error.ws.not_found');
				if (row.source === target) throw new ApiError(409, 'error.conflict');
				if (!available[row.source]) throw unavailable();
				const queued = await sql`insert into auth.media_copies(id,tenant_id,scope) values(${id},${tenantId},${scope})
 on conflict(id) do update set status='queued',updated_at=now(),revision=auth.media_copies.revision+1 where auth.media_copies.status='failed' returning id`.execute(
					tx,
				);
				if (queued.rows.length) {
					row.status = 'queued';
					await audit(
						tx,
						{ action: 'media.copy.requested', actorId: userId, tenantId, target: id, meta: { target, scope } },
						caller,
					);
				}
			} else {
				await sql`insert into auth.media_targets(tenant_id,scope,storage) values(${tenantId},${scope},${target})
 on conflict(tenant_id,scope) do update set storage=excluded.storage,updated_at=now(),revision=auth.media_targets.revision+1`.execute(
					tx,
				);
				await audit(
					tx,
					{ action: 'media.storage.changed', tenantId, actorId: userId, target: scope, meta: { target } },
					caller,
				);
			}
		}
		return { area, rows, available, active: await activeTarget(s, tx, area) };
	});
	return inspect(s, data.area, data.rows, data.active, data.available);
}
