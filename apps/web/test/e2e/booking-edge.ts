import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { widgetSnippet } from '../../src/lib/features/booking/embed.ts';

async function freePort() {
	const server = createServer();
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('Missing TCP port');
	const closed = once(server, 'close');
	server.close();
	await closed;
	return address.port;
}
/** Start the deployed Caddy header/routing rules on an ephemeral HTTP host, with the real test API upstream. */
export async function bookingEdge(api: string, key: string) {
	const dir = mkdtempSync(join(tmpdir(), 'clinks-booking-edge-')),
		port = await freePort();
	const origin = 'http://127.0.0.1:' + port,
		name = 'clinks-booking-' + randomUUID();
	const raw = readFileSync('../../infra/production/Caddyfile', 'utf8');
	const config = raw
		.slice(0, raw.indexOf('{$API_HOST} {'))
		.replace('{$WEB_HOST}', ':80')
		.replace('import /etc/caddy/web-routes/*.caddy', '')
		.replaceAll('api:8787', new URL(api).host.replace(/^(localhost|127\.0\.0\.1)(?=:|$)/, 'host.docker.internal'));
	const pilot = readFileSync('../../infra/production/debi/sites/infralink.caddy', 'utf8').replace(
		'infralink.clinks.ch {',
		'http://infralink.clinks.ch {',
	);
	// A distinctive upstream reply proves forwarding and lets the test check the edge's final frame policy.
	const pilotUpstream = `:19870 {
		header X-Frame-Options SAMEORIGIN
		header Content-Security-Policy "frame-ancestors *"
		respond "pilot:{uri}"
	}`;
	writeFileSync(join(dir, 'Caddyfile'), [config, pilot, pilotUpstream].join('\n'));
	const image =
		process.env.CLINKS_TEST_CADDY_IMAGE ??
		/FROM (caddy:[^ ]+) AS edge/.exec(readFileSync('../../infra/production/Dockerfile', 'utf8'))![1];
	const frame = widgetSnippet(new URL('/embed/book#' + encodeURIComponent(key), origin), 'Buchung');
	const host = createServer((_req, res) => {
		res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
		res.end(
			'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style>' +
				frame,
		);
	});
	let started = false;
	const close = async () => {
		if (host.listening) {
			const closed = once(host, 'close');
			host.close();
			host.closeAllConnections();
			await closed;
		}
		try {
			if (started) execFileSync('docker', ['rm', '-f', name], { stdio: 'pipe' });
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	};
	try {
		execFileSync(
			'docker',
			[
				'run',
				'-d',
				'--rm',
				'--add-host',
				'host.docker.internal:host-gateway',
				'--add-host',
				'infralink-pilot-web:127.0.0.1',
				'-p',
				'127.0.0.1:' + port + ':80',
				'--name',
				name,
				'-v',
				dir + ':/etc/caddy:ro',
				'-v',
				resolve('build') + ':/srv:ro',
				image,
			],
			{ stdio: 'pipe' },
		);
		started = true;
		for (let i = 0; i < 50; i++) {
			if (
				await fetch(origin + '/embed/book').then(
					(r) => r.ok,
					() => false,
				)
			)
				break;
			await new Promise((r) => setTimeout(r, 100));
		}
		host.listen(0, '127.0.0.1');
		await once(host, 'listening');
		const addr = host.address();
		if (!addr || typeof addr === 'string') throw new Error('Missing iframe host');
		return { origin, url: 'http://127.0.0.1:' + addr.port, close };
	} catch (error) {
		await close();
		throw error;
	}
}
