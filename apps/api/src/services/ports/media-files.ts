import type { Db } from '@clinks/db/client';
import type { MediaScope } from '@clinks/domain/media';

export type Area = { tenantId: string; scope: MediaScope };

export interface RenditionReader {
	list(prefix: string): Promise<{ name: string; size: number }[]>;
	renditionBytes(key: string): Promise<Uint8Array<ArrayBuffer>>;
}

export interface Renditions extends RenditionReader {
	write(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
	remove(key: string): Promise<void>;
	removeRendition(prefix: string): Promise<void>;
	toFile(key: string, path: string): Promise<void>;
	fromFile(key: string, path: string, contentType: string): Promise<void>;
}

/** Direct upload is only available on a bucket. The SQL adapter uses transactional blocks. */
export interface MultipartUploads {
	begin(key: string, mime: string): Promise<string>;
	received(
		key: string,
		uploadId: string,
		bytes: number,
		checksums: Record<string, string>,
	): Promise<{ n: number; checksum: string }[]>;
	signPart(key: string, uploadId: string, n: number, bytes: number, checksum: string): Promise<string>;
	finish(key: string, uploadId: string, bytes: number, checksums: Record<string, string>): Promise<void>;
	abort(key: string, uploadId: string): Promise<void>;
}

export interface MediaBucket extends Renditions, MultipartUploads {
	check(): Promise<void>;
}

export type TenantMediaFiles = (db: Db, area: Area) => Renditions;
// An encoder reads one original and writes the new rendition under the leased prefix.
export type EncodeVideo = (input: {
	files: Pick<Renditions, 'toFile' | 'fromFile'>;
	source: string;
	prefix: string;
	mime: string;
}) => Promise<number>;
export class InvalidVideo extends Error {}
