import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { uuid } from '../../crypto.ts';
import { audit } from '../audit.ts';
import type { Renditions, RenditionReader } from '../ports/media-files.ts';
import { selectStore, type MediaBackend } from './stores.ts';

type Job = { id: string; prefix: string; provider: string; tenantId: string; scope: MediaScope; lease: string };
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const mime = (name: string) =>
	name.endsWith('.ts') ? 'video/mp2t' : name.endsWith('.jpg') ? 'image/jpeg' : 'application/vnd.apple.mpegurl';

async function claim(tx: Tx, scope: MediaScope) {
	const result = await sql<Job>`with job as (
 select c.id,s.provider,s.provider_ref from auth.media_copies c join auth.media_sources s on c.id=s.id
 where c.scope=${scope} and media_can(c.scope,'edit') and (c.status='queued' or (c.status='running' and c.lease_until<=now()))
 order by c.updated_at limit 1 for update of c skip locked)
 update auth.media_copies c set status='running',lease=${uuid()},lease_until=now()+interval '5 minutes',updated_at=now()
 from job where c.id=job.id returning c.id,c.tenant_id,c.scope,c.lease,job.provider,job.provider_ref as prefix`.execute(
		tx,
	);
	return result.rows[0];
}

async function copy(
	source: RenditionReader,
	target: Pick<Renditions, 'write' | 'list' | 'renditionBytes'>,
	prefix: string,
	progress: (done: number, total: number) => Promise<void>,
) {
	const files = await source.list(prefix);
	const existing = new Map((await target.list(prefix)).map((f) => [f.name, f.size]));
	const sizes = new Map(files.map((f) => [f.name, f.size]));
	if (!sizes.has('index.m3u8') || !sizes.has('poster.jpg') || !files.some((f) => f.name.endsWith('.ts')))
		throw Error('Incomplete source');
	let done = 0;
	await progress(0, files.length);
	for (const { name, size } of files) {
		if (!/^[a-zA-Z0-9_-]+\.(?:m3u8|ts|jpg)$/u.test(name) || !size) throw Error('Invalid rendition');
		const key = prefix + name;
		const bytes = await source.renditionBytes(key);
		if (bytes.length !== size) throw Error('Source changed');
		if (name.endsWith('.m3u8')) {
			const lines = new TextDecoder().decode(bytes).split(/\r?\n/u);
			if (lines[0] !== '#EXTM3U' || lines.some((line) => line && !line.startsWith('#') && !sizes.has(line)))
				throw Error('Incomplete playlist');
		}
		const hash = digest(bytes);
		if (existing.get(name) !== size || digest(await target.renditionBytes(key)) !== hash) {
			await target.write(key, bytes, mime(name));
			if (digest(await target.renditionBytes(key)) !== hash) throw Error('Copy mismatch');
		}
		done++;
		if (done % 10 === 0 || done === files.length) await progress(done, files.length);
	}
	const verified = await target.list(prefix);
	if (verified.length !== files.length || verified.some((f) => sizes.get(f.name) !== f.size))
		throw Error('Incomplete copy');
}

async function run(s: MediaBackend, tenantId: string, scope: MediaScope) {
	const scoped = <T>(fn: (tx: Tx) => Promise<T>) => inScope(s.db, { tenantId, userId: null }, fn);
	const job = await scoped((tx) => claim(tx, scope));
	if (!job) return;
	const lease = sql`id=${job.id} and lease=${job.lease} and status='running'`;
	let status = 'failed';
	try {
		const fromS3 = job.provider === 'ch-s3-hls';
		const source = selectStore(s, job, fromS3 ? 's3' : 'postgres');
		const target = selectStore(s, job, fromS3 ? 'postgres' : 's3');
		await copy(source, target, job.prefix, async (done, total) => {
			const r = await scoped((tx) =>
				sql`update auth.media_copies set completed=${done},total=${total},lease_until=now()+interval '5 minutes',updated_at=now() where ${lease} returning id`.execute(
					tx,
				),
			);
			if (!r.rows.length) throw Error('Stale copy');
		});
		status = 'ready';
	} finally {
		await scoped(async (tx) => {
			const r =
				await sql`update auth.media_copies set status=${status},lease=null,lease_until=null,updated_at=now() where ${lease} returning id`.execute(
					tx,
				);
			if (r.rows.length)
				await audit(tx, { action: 'media.copy.' + status, tenantId, actorId: null, target: job.id }, null);
		});
	}
}
export async function runCopies(s: MediaBackend) {
	const areas = await sql<{ workspace: string; area: MediaScope }>`select * from media_copy_due_scopes()`.execute(s.db);
	for (const { workspace, area } of areas.rows) {
		try {
			await run(s, workspace, area);
		} catch (error) {
			console.error(JSON.stringify({ event: 'media.copy.failed', type: (error as Error).name }));
		}
	}
}
