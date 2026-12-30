import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EncodeVideo } from '../../services/ports/media-files.ts';

function contentType(file: string) {
	if (file.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
	if (file.endsWith('.ts')) return 'video/mp2t';
	return 'image/jpeg';
}

/** The encoder receives a private, empty directory for the duration of this attempt. */
export function fileEncoder(encode: (folder: string, mime: string) => Promise<number>): EncodeVideo {
	return async ({ files, source, prefix, mime }) => {
		const folder = await mkdtemp(join(tmpdir(), 'clinks-rendition-'));
		try {
			await files.toFile(source, join(folder, 'original'));
			const duration = await encode(folder, mime);
			for (const file of await readdir(folder)) {
				if (file === 'original') continue;
				await files.fromFile(prefix + file, join(folder, file), contentType(file));
			}
			return duration;
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	};
}
