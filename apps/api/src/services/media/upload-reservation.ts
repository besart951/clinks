import { sql } from 'kysely';
import type { MediaUploadInput } from '@clinks/contracts/media-uploads';
import type { MediaScope } from '@clinks/domain/media';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import type { Services, Caller } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import { audit } from '../audit.ts';
import { activeTarget, bucket, unavailable } from './stores.ts';
import { uploadStatus } from './upload-parts.ts';
import { selectJob, sourceKey, type Upload, uploadConflict, uploadNotFound, uploadView } from './upload-record.ts';

type Dependencies = Pick<Services, 'mediaStorage' | 'mediaPostgres' | 'mediaQuotaBytes' | 'now'>;

function matchesReservation(before: Upload, input: MediaUploadInput) {
	return (
		before.sizeBytes === input.sizeBytes &&
		before.mime === input.mime &&
		before.title === input.title &&
		before.language === input.language &&
		(!input.assetId || before.assetId === input.assetId)
	);
}

async function reserveAsset(tx: Tx, tenantId: string, area: MediaScope, input: Pick<MediaUploadInput, 'assetId'>) {
	const library = await tx
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', area)
		.executeTakeFirst();
	if (!library) throw uploadNotFound();
	const assetId = input.assetId ?? uuid();
	if (input.assetId) {
		if (
			!(await tx
				.selectFrom('mediaAssets')
				.select('id')
				.where('scope', '=', area)
				.where('tenantId', '=', tenantId)
				.where('id', '=', assetId)
				.executeTakeFirst())
		)
			throw uploadNotFound();
	} else
		await tx.insertInto('mediaAssets').values({ id: assetId, scope: area, libraryId: library.id, tenantId }).execute();

	return { assetId, libraryId: library.id };
}

export async function reserveOriginal(
	s: Dependencies,
	tx: Tx,
	actor: MemberScope,
	area: MediaScope,
	input: MediaUploadInput,
	caller: Caller,
) {
	const { tenantId, userId } = actor;
	// Quota belongs to the tenant across both libraries. Serialize before
	// checking for an earlier reservation so a replay cannot spend it twice.
	await sql`select pg_advisory_xact_lock(hashtextextended(${'media-quota:' + tenantId},0))`.execute(tx);
	const before = await selectJob(tx, tenantId, area, input.id).executeTakeFirst();
	if (before) {
		if (!matchesReservation(before, input)) throw uploadConflict();
		return uploadStatus(s, tx, before, s.now());
	}
	const storage = await activeTarget(s, tx, { scope: area, tenantId });
	if (storage === 'postgres' && !s.mediaPostgres) throw unavailable();
	const store = storage === 's3' ? bucket(s) : undefined;
	const usage = await sql<{ used: string }>`select media_reserved_bytes() as used`.execute(tx);
	if (Number(usage.rows[0].used) + input.sizeBytes > (s.mediaQuotaBytes ?? 5 * 1024 ** 3))
		throw new ApiError(413, 'error.ws.storage_quota');

	const { assetId, libraryId } = await reserveAsset(tx, tenantId, area, input);
	const key = sourceKey({ tenantId, scope: area, id: input.id });
	const multipartId = store ? await store.begin(key, input.mime) : uuid();
	try {
		const row = await tx
			.insertInto('auth.mediaUploads')
			.values({
				id: input.id,
				scope: area,
				tenantId,
				assetId,
				libraryId,
				storage,
				multipartId,
				mime: input.mime,
				title: input.title,
				language: input.language,
				sizeBytes: input.sizeBytes,
				expiresAt: new Date(+s.now() + 86400000),
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		await audit(tx, { action: 'media.upload.opened', tenantId, actorId: userId, target: row.id }, caller);
		return uploadView(row, s.now());
	} catch (e) {
		await store?.abort(key, multipartId).catch(() => undefined);
		throw e;
	}
}
