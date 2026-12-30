import { setTimeout as delay } from 'node:timers/promises';
import { createDb } from '@clinks/db/client';
import { loadMediaStore } from './media-config.ts';
import { fileEncoder } from './adapters/media/rendition.ts';
import { encodeVideo } from './adapters/media/ffmpeg.ts';
import { postgresMedia } from './adapters/media/postgres.ts';
import { runMediaJobs } from './services/media/worker.ts';

const { mediaStorage, mediaPostgres } = loadMediaStore(process.env);
if ((!mediaStorage && !mediaPostgres) || !process.env.DATABASE_URL)
	throw Error('Media worker needs its private media store and scoped database login');
const db = createDb(process.env.DATABASE_URL, { max: 3 });
const backend = { db, mediaStorage, mediaPostgres: mediaPostgres ? postgresMedia : undefined };
const encode = fileEncoder(encodeVideo);
let stopping = false;
process.once('SIGTERM', () => {
	stopping = true;
});
process.once('SIGINT', () => {
	stopping = true;
});
try {
	while (!stopping) {
		try {
			await runMediaJobs(backend, encode);
		} catch (error) {
			console.error(JSON.stringify({ event: 'media.worker.failed', type: (error as Error).name }));
		}
		if (!stopping) await delay(2000);
	}
} finally {
	await db.destroy();
}
