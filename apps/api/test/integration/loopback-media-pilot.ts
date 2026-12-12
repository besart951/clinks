import { sql } from 'kysely';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { MediaPaymentGateway } from '../../src/services/media/payment-gateway.ts';
import { serve } from '@hono/node-server';
import { S3Client } from '@aws-sdk/client-s3';
import { basename, join } from 'node:path';
import { runCopies } from '../../src/services/media/copies.ts';
import { readFile, readdir, stat } from 'node:fs/promises';
import { startApi } from './harness.ts';
import { MediaStore } from '../../src/media-store.ts';

/** The real application and a disposable migrated database, with locally generated objects in place of external S3. */
export async function loopbackMediaPilot(directory: string, webOrigin: string, port: number) {
	const origin = new URL(webOrigin);
	if (origin.hostname !== '127.0.0.1') throw Error('Pilot binds to loopback only');
	const store = new MediaStore(new S3Client({ region: 'test' }), 'synthetic');
	store.list = async () =>
		Promise.all(
			(await readdir(directory))
				.filter((name) => name !== 'original')
				.map(async (name) => ({ name, size: (await stat(join(directory, name))).size })),
		);
	let originReads = 0;
	store.renditionBytes = async (key) => {
		const file = basename(key);
		if (!/^(?:index\.m3u8|(?:low|high)(?:\.m3u8|-\d{5}\.ts)|poster\.jpg)$/.test(file)) throw Error('Unknown fixture');
		originReads++;
		return new Uint8Array(await readFile(join(directory, file)));
	};
	const paidAt = new Date(),
		end = new Date(+paidAt + 86400000);
	const payments: MediaPaymentGateway = {
		async create(terms) {
			if (terms.account !== 'acct_local_pilot') throw Error('Unexpected test merchant');
			return { session: 'cs_' + terms.orderId, url: 'https://checkout.stripe.com/test/' + terms.orderId };
		},
		async read(terms, session) {
			if (terms.account !== 'acct_local_pilot' || session !== 'cs_' + terms.orderId)
				throw Error('Unexpected test order');
			return {
				state: 'active',
				subscription: null,
				periods: [
					{
						ref: 'ch_' + terms.orderId,
						charge: 'ch_' + terms.orderId,
						from: paidAt,
						until: end,
						refunded: false,
						receipt: null,
					},
				],
			};
		},
		async cancel() {
			throw Error('Fixture uses one-day passes');
		},
		event() {
			return null;
		},
	};
	const sourceUrl = new URL(
		process.env.TEST_DATABASE_OWNER_URL ?? 'postgres://clinks:clinks-dev@localhost:5432/clinks',
	);
	if (!['localhost', '127.0.0.1', '[::1]'].includes(sourceUrl.hostname)) throw Error('Use a local test database');
	const api = await startApi(undefined, {
		mediaStorage: store,
		mediaPostgres: true,
		webOrigin,
		mediaPayments: payments,
	});
	async function restore() {
		// Mirror a real encoded clip in the disposable pilot database and verify every block after restore.
		await sql`insert into auth.media_copies(id,tenant_id,scope) select id,tenant_id,scope from auth.media_sources where scope='physio' limit 1`.execute(
			api.owner,
		);
		await runCopies({ db: api.db, mediaStorage: store, mediaPostgres: true });
		const copied = await sql`select id from auth.media_copies where status='ready'`.execute(api.owner);
		if (copied.rows.length !== 1) throw Error('Expected a verified media copy before restore');

		const {
			rows: [{ name }],
		} = await sql<{ name: string }>`SELECT current_database() AS name`.execute(api.owner);
		const script = fileURLToPath(new URL('../../../../infra/production/media-pilot-restore.sh', import.meta.url));
		return execFileSync('bash', [script, name], {
			encoding: 'utf8',
			timeout: 180000,
			env: {
				...process.env,
				PGHOST: sourceUrl.hostname,
				PGPORT: sourceUrl.port || '5432',
				PGUSER: decodeURIComponent(sourceUrl.username),
				PGPASSWORD: decodeURIComponent(sourceUrl.password),
			},
		})
			.trim()
			.split('\n');
	}
	const server = serve({
		port,
		hostname: '127.0.0.1',
		fetch: async (req) => {
			const result = await api.app.fetch(req);
			await api.mailWorker.drain();
			return result;
		},
	});
	return {
		api,
		restore,
		reads: () => originReads,
		async stop() {
			await new Promise<void>((res, rej) => server.close((e) => (e ? rej(e) : res())));
			store.client.destroy();
			await api.stop();
		},
	};
}
