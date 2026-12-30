import { hashSecret } from '../../crypto.ts';
import { sql } from 'kysely';
import { z } from 'zod';
import { inScope } from '@clinks/db/scope';
import { playbackClip } from '@clinks/contracts/media-playback';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { forbidden, ApiError } from '../../errors.ts';
import { trainingAccess } from './training-access.ts';
import { authorizeMediaPlayback } from './access.ts';
import { resolveMediaViewer } from './viewer-identity.ts';
import { readPublishedCaptions } from './editorial-reads.ts';
import { readRendition } from './stores.ts';
import type { Services, WithSecrets } from '../context.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPostgres' | 'mediaStorage'> & WithSecrets<'open' | 'seal'>;

const claims = playbackClip.extend({ viewerId: z.uuid().nullable(), expiry: z.number().int() });
type Clip = z.infer<typeof playbackClip>;
const purpose = (ctx: ViewerContext) => 'media-playback-v1/' + ctx.tenantId + '/' + ctx.scope;
const absent = () => new ApiError(404, 'error.ws.not_found');
const maxAgeMs = 120000;

/** Only immutable rendition bytes enter this cache. Rights are read before every lookup. */
export class RenditionCache {
	private entries = new Map<string, Uint8Array<ArrayBuffer>>();
	private bytes = 0;
	private readonly limit: number;
	constructor(limit = 32 * 1024 * 1024) {
		this.limit = limit;
	}
	async read(key: string, load: () => Promise<Uint8Array<ArrayBuffer>>) {
		const hit = this.entries.get(key);
		if (hit) {
			this.entries.delete(key);
			this.entries.set(key, hit);
			return hit;
		}
		const bytes = await load();
		if (bytes.length > this.limit) return bytes;
		// Another request may have filled the same key while S3 was responding.
		if (!this.entries.has(key)) {
			while (this.bytes + bytes.length > this.limit) {
				const oldest = this.entries.keys().next().value;
				if (oldest === undefined) break;
				this.bytes -= this.entries.get(oldest)!.length;
				this.entries.delete(oldest);
			}
			this.entries.set(key, bytes);
			this.bytes += bytes.length;
		}
		return bytes;
	}
}
export function mediaPlayback(s: Dependencies) {
	const cache = new RenditionCache();
	function check(
		ctx: ViewerContext,
		clip: Clip,
		cookie: string | undefined,
		expected?: string | null,
		wantCaptions = false,
	) {
		return inScope(s.db, { tenantId: ctx.tenantId, userId: null }, async (tx) => {
			const now = s.now();
			const viewerId = expected === null || !cookie ? null : (await resolveMediaViewer(tx, ctx, cookie, now)).viewerId;
			if (expected !== undefined && expected !== viewerId) throw forbidden();
			if (clip.trainingId && !viewerId) throw forbidden();
			const access =
				clip.trainingId && viewerId
					? await trainingAccess(tx, { ...ctx, viewerId }, clip.trainingId, clip, now)
					: await authorizeMediaPlayback(tx, { ...ctx, ...clip, viewerId }, now);
			if (!access.allowed) throw forbidden();
			const { rows } = await sql<{
				prefix: string;
				provider: string;
				mirrored: boolean;
			}>`select s.provider_ref as prefix,s.provider,exists(select from auth.media_copies c where c.id=s.id and c.status='ready') as mirrored from media_version_publications p join auth.media_sources s on
    (s.tenant_id,s.scope,s.id)=(p.tenant_id,p.scope,p.source_version_id) where p.tenant_id=${ctx.tenantId} and p.scope=${ctx.scope} and p.id=${clip.versionId} and s.provider in ('ch-s3-hls','ch-postgres-hls')`.execute(
				tx,
			);
			if (!rows[0]) throw absent();
			return {
				viewerId,
				expires: Math.min(now.getTime() + maxAgeMs, access.validUntil?.getTime() ?? Infinity),
				...rows[0],
				captions: wantCaptions ? await readPublishedCaptions(tx, ctx.tenantId, ctx.scope, clip.versionId) : null,
			};
		});
	}
	const renewPurpose = (ctx: ViewerContext, ticket: string) =>
		purpose(ctx) + '/renew/' + hashSecret(ticket).toString('hex');
	async function unpack(ctx: ViewerContext, ticket: string, lease: string | undefined) {
		let value: z.infer<typeof claims>;
		try {
			value = claims.parse(
				JSON.parse(await s.secrets.open(lease ?? ticket, lease ? renewPurpose(ctx, ticket) : purpose(ctx))),
			);
		} catch {
			throw forbidden();
		}
		if (s.now().getTime() >= value.expiry) throw forbidden();
		return value;
	}
	return {
		async issue(ctx: ViewerContext, clip: Clip, cookie: string | undefined) {
			const result = await check(ctx, clip, cookie, undefined, true);
			const ticket = await s.secrets.seal(
				JSON.stringify({ ...clip, viewerId: result.viewerId, expiry: result.expires }),
				purpose(ctx),
			);
			return {
				path: '/public/media/' + ctx.tenantId + '/' + ctx.scope + '/play/' + ticket + '/',
				expiresAt: new Date(result.expires).toISOString(),
				hasCaptions: !!result.captions,
			};
		},
		async renew(ctx: ViewerContext, ticket: string, cookie: string | undefined, lease: string | undefined) {
			const value = await unpack(ctx, ticket, lease);
			const { expires } = await check(ctx, value, cookie, value.viewerId);
			return {
				lease: await s.secrets.seal(JSON.stringify({ ...value, expiry: expires }), renewPurpose(ctx, ticket)),
				expiresAt: new Date(expires).toISOString(),
			};
		},
		async read(
			ctx: ViewerContext,
			ticket: string,
			file: string,
			cookie: string | undefined,
			lease: string | undefined,
		) {
			const value = await unpack(ctx, ticket, lease);
			const result = await check(ctx, value, cookie, value.viewerId, file === 'captions.vtt');
			if (file === 'captions.vtt') {
				if (!result.captions) throw absent();
				return new TextEncoder().encode(result.captions);
			}
			const key = result.prefix + file;
			return cache.read(ctx.tenantId + '/' + ctx.scope + '/' + key, () => readRendition(s, ctx, result, key));
		},
	};
}
