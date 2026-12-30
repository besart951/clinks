import type { Tx } from '@clinks/db/scope';
import { ApiError } from '../../errors.ts';
import type { ContractPdf } from '../ports/contract-pdf.ts';
import type { Services, WithSecrets } from '../context.ts';
import { digest, missing, type ContractRow } from './common.ts';

export type PdfReader = Pick<Services, 'stores'> & WithSecrets<'open'>;
type PdfWriter = Pick<Services, 'stores'> & WithSecrets<'seal'>;

type ObjectReference = { key: string; storageId: string | null; version: string; sha256: string };
export async function writePdf(
	tx: Tx,
	services: PdfWriter,
	tenantId: string,
	id: string,
	kind: 'clean-base' | 'sealed',
	bytes: Uint8Array,
): Promise<ObjectReference> {
	const { store, storageId } = await services.stores.active(tx, tenantId);
	if (!store) throw new ApiError(503, 'error.ws.storage_secret');
	const sha256 = digest(bytes),
		key = tenantId + '/contracts/' + id + '/' + kind + '/' + sha256;
	const encrypted = await services.secrets.seal(Buffer.from(bytes).toString('base64'), key);
	const version = await store.put(key, Buffer.from(encrypted), 'application/octet-stream');
	return { key, storageId, version, sha256 };
}
export async function readPdf(
	tx: Tx,
	services: PdfReader,
	ref: { key: string | null; storageId: string | null; version: string | null; sha256: string | null },
) {
	if (!ref.key || !ref.version || !ref.sha256) throw missing();
	const store = await services.stores.of(tx, ref.storageId);
	if (!store) throw new ApiError(503, 'error.ws.storage_secret');
	const encrypted = await store.read(ref.key, ref.version);
	const bytes = Buffer.from(await services.secrets.open(Buffer.from(encrypted).toString(), ref.key), 'base64');
	if (digest(bytes) !== ref.sha256) throw new ApiError(500, 'error.internal');
	return bytes;
}
export type BasePdfReader = PdfReader & { pdf: Pick<ContractPdf, 'clean'> };
export async function basePdf(
	tx: Tx,
	services: BasePdfReader,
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
	return Buffer.from((await services.pdf.clean(bytes)).bytes);
}
export async function sealedPdf(tx: Tx, services: PdfReader, row: ContractRow) {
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
