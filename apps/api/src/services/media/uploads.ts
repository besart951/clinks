import type { MediaUploadInput } from '@clinks/contracts/media-uploads';
import type { Tx } from '@clinks/db/scope';
import type { MediaScope } from '@clinks/domain/media';
import { mediaPermission } from '@clinks/domain/media';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission, type MemberScope } from '../permissions.ts';
import { authorizePart, finishOriginal, storeBlock, uploadStatus } from './upload-parts.ts';
import {
	maxEncodingAttempts,
	selectJob,
	uploadConflict,
	uploadNotFound,
	uploadView,
	type Upload,
} from './upload-record.ts';
import { reserveOriginal } from './upload-reservation.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPostgres' | 'mediaStorage' | 'mediaQuotaBytes'>;

type LockedJob = { tx: Tx; actor: MemberScope; row: Upload };

async function enqueue(
	s: Pick<Dependencies, 'now' | 'mediaStorage' | 'mediaPostgres'>,
	{ tx, actor, row }: LockedJob,
	retry: boolean,
	caller: Caller,
) {
	const view = uploadView(row, s.now());
	if (['queued', 'processing', 'ready'].includes(view.status)) return view;
	if (row.expiresAt <= s.now() || view.status !== (retry ? 'failed' : 'uploading')) throw uploadConflict();
	if (retry && row.attempts >= maxEncodingAttempts) throw uploadConflict();
	if (retry && row.failure === 'invalid') throw new ApiError(400, 'error.validation');
	if (!retry) await finishOriginal(s, tx, row);
	const updated = await tx
		.updateTable('auth.mediaUploads')
		.set({ status: 'queued', failure: null, updatedAt: s.now() })
		.where('id', '=', row.id)
		.returningAll()
		.executeTakeFirstOrThrow();
	await audit(
		tx,
		{
			action: retry ? 'media.upload.retried' : 'media.upload.queued',
			tenantId: actor.tenantId,
			actorId: actor.userId,
			target: row.id,
		},
		caller,
	);
	return uploadView(updated, s.now());
}

export function mediaUploads(s: Dependencies) {
	function authorized<T>(claims: AccessClaims, area: MediaScope, execute: (tx: Tx, actor: MemberScope) => Promise<T>) {
		return withPermission(s.db, claims, mediaPermission(area, 'edit'), execute);
	}
	function locked<T>(claims: AccessClaims, area: MediaScope, id: string, run: (job: LockedJob) => Promise<T>) {
		return authorized(claims, area, async (tx, actor) => {
			const row = await selectJob(tx, actor.tenantId, area, id).forUpdate().executeTakeFirst();
			if (!row) throw uploadNotFound();
			return run({ tx, actor, row });
		});
	}
	return {
		recentUploads(claims: AccessClaims, area: MediaScope) {
			return authorized(claims, area, async (tx, actor) => {
				const rows = await tx
					.selectFrom('auth.mediaUploads')
					.selectAll()
					.where('tenantId', '=', actor.tenantId)
					.where('scope', '=', area)
					.orderBy('createdAt', 'desc')
					.limit(50)
					.execute();
				const now = s.now();
				return rows.map((row) => ({
					...uploadView(row, now),
					title: row.title,
					language: row.language,
					mime: row.mime,
				}));
			});
		},
		getUpload(claims: AccessClaims, area: MediaScope, id: string) {
			return authorized(claims, area, async (tx, actor) => {
				const row = await selectJob(tx, actor.tenantId, area, id).executeTakeFirst();
				if (!row) throw uploadNotFound();
				return uploadStatus(s, tx, row, s.now());
			});
		},
		reserveUpload(claims: AccessClaims, area: MediaScope, input: MediaUploadInput, caller: Caller) {
			return authorized(claims, area, (tx, actor) => reserveOriginal(s, tx, actor, area, input, caller));
		},
		uploadPart(claims: AccessClaims, area: MediaScope, id: string, n: number, checksum: string) {
			return locked(claims, area, id, ({ tx, row }) => authorizePart(s, tx, row, s.now(), n, checksum));
		},
		putBlock(claims: AccessClaims, area: MediaScope, id: string, n: number, bytes: Uint8Array) {
			return locked(claims, area, id, ({ tx, row }) => {
				if (!s.mediaPostgres) throw uploadConflict();
				return storeBlock(tx, row, s.now(), n, bytes);
			});
		},
		queueUpload(claims: AccessClaims, area: MediaScope, id: string, retry: boolean, caller: Caller) {
			return locked(claims, area, id, (job) => enqueue(s, job, retry, caller));
		},
	};
}
