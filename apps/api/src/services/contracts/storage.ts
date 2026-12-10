import { sanitizeBasePdf } from '@clinks/contract-pdf';
import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import { tenantStores } from '../storage.ts';
import type { Services } from '../context.ts';
import { digest, missing, type ContractRow } from './common.ts';

type ObjectReference = { key: string; storageId: string | null; version: string; sha256: string };
export async function writePdf(
	tx: Tx,
	services: Services,
	tenantId: string,
	id: string,
	kind: 'clean-base' | 'sealed',
	bytes: Uint8Array,
): Promise<ObjectReference> {
	const { store, storageId } = await tenantStores(services).active(tx, tenantId);
	if (!store) throw new ApiError(503, 'error.ws.storage_secret');
	const sha256 = digest(bytes),
		key = tenantId + '/contracts/' + id + '/' + kind + '/' + sha256;
	const encrypted = await services.secrets.seal(Buffer.from(bytes).toString('base64'), key);
	const version = await store.put(key, Buffer.from(encrypted), 'application/octet-stream');
	return { key, storageId, version, sha256 };
}
export async function readPdf(
	tx: Tx,
	services: Services,
	ref: { key: string | null; storageId: string | null; version: string | null; sha256: string | null },
) {
	if (!ref.key || !ref.version || !ref.sha256) throw missing();
	const store = await tenantStores(services).of(tx, ref.storageId);
	if (!store) throw new ApiError(503, 'error.ws.storage_secret');
	const encrypted = await store.read(ref.key, ref.version);
	const bytes = Buffer.from(await services.secrets.open(Buffer.from(encrypted).toString(), ref.key), 'base64');
	if (digest(bytes) !== ref.sha256) throw new ApiError(500, 'error.internal');
	return bytes;
}
export async function basePdf(
	tx: Tx,
	services: Services,
	row: {
		basePdfObjectKey: string | null;
		basePdfStorageId: string | null;
		basePdfObjectVersion: string | null;
		basePdfSha256: string | null;
	},
) {
	const bytes = await readPdf(tx, services, {
		key: row.basePdfObjectKey,
		storageId: row.basePdfStorageId,
		version: row.basePdfObjectVersion,
		sha256: row.basePdfSha256,
	});
	if (row.basePdfObjectKey?.endsWith('/clean-base/' + row.basePdfSha256)) return bytes;
	return Buffer.from((await sanitizeBasePdf(bytes)).bytes);
}
export async function sealedPdf(tx: Tx, services: Services, row: ContractRow) {
	if (row.status !== 'signed') throw missing();
	if (row.archivedPdfBytes) {
		if (digest(row.archivedPdfBytes) !== row.sealedPdfSha256) throw new ApiError(500, 'error.internal');
		return Buffer.from(row.archivedPdfBytes);
	}
	return readPdf(tx, services, {
		key: row.sealedPdfObjectKey,
		storageId: row.sealedPdfStorageId,
		version: row.sealedPdfObjectVersion,
		sha256: row.sealedPdfSha256,
	});
}
