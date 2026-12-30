import { beforeAll, afterAll, expect, it, vi } from 'vitest';
import { startApi, type Api } from './harness.ts';
import { personPartyOps } from './fixtures.ts';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { addDays } from '@clinks/domain/dates';
import { S3Client } from '@aws-sdk/client-s3';
import { MediaStore } from '../../src/adapters/media/s3.ts';
import { uuid } from '../../src/crypto.ts';
import { inScope } from '@clinks/db/scope';
import { authorizeMediaPlayback } from '../../src/services/media/access.ts';
let api: Api, admin: Awaited<ReturnType<Api['administrator']>>;
const store = new MediaStore(new S3Client({ region: 'test' }), 'synthetic');
beforeAll(async () => {
	vi.spyOn(store, 'renditionBytes').mockResolvedValue(new TextEncoder().encode('#EXTM3U'));
	api = await startApi(undefined, { mediaStorage: store });
	admin = await api.administrator('plans-lead@example.test', 'Lehrpraxis');
});
afterAll(async () => {
	await api?.stop();
	store.client.destroy();
});
for (const scope of ['physio', 'spitex'] as const)
	it('assigns, notifies once, extends, replaces and revokes a personal ' + scope + ' plan', async () => {
		const t = admin.tenantId,
			owner = api.owner,
			w = admin.browser,
			token = admin.token,
			email = scope + '-viewer@example.test',
			guest = api.client();
		expect(
			(
				await w.call('PUT', '/media/' + scope + '/settings', {
					token,
					body: { ...emptyLibrarySettings(), personalAssignments: true, internalLibrary: true },
				})
			).status,
		).toBe(200);
		const settings = await owner
			.selectFrom('mediaLibraries')
			.select('id')
			.where('tenantId', '=', t)
			.where('scope', '=', scope)
			.executeTakeFirstOrThrow();
		const asset = uuid(),
			source = uuid();
		await owner.insertInto('mediaAssets').values({ id: asset, tenantId: t, scope, libraryId: settings.id }).execute();
		await owner
			.insertInto('mediaVersions')
			.values({ id: source, tenantId: t, scope, assetId: asset, title: 'Quelle', language: 'de', durationSeconds: 60 })
			.execute();
		await owner
			.insertInto('auth.mediaSources')
			.values({ id: source, scope, tenantId: t, provider: 'ch-s3-hls', providerRef: 'synthetic/' + scope + '/' })
			.execute();
		const edit = '/media/' + scope + '/editorial/video/' + asset;
		const details = {
			...newEditorialDraft('Erste Fassung', source),
			instructions: 'Ausführung',
			personalEligible: true,
		};
		async function publish(revision: number, title: string) {
			expect((await w.call('PUT', edit, { token, body: { revision, draft: { ...details, title } } })).status).toBe(200);
			const published = await w.call('POST', edit + '/publish', { token, body: { revision: revision + 1 } });
			expect(published.status).toBe(200);
			return published.body.currentVersionId as string;
		}
		const version = await publish(0, 'Erste Fassung');
		let recipient: string;
		const viewer = '/public/media/' + t + '/' + scope + '/viewer';
		if (scope === 'physio') {
			const patient = personPartyOps({ email });
			recipient = patient.id;
			expect(
				(
					await w.call('POST', '/sync/write', {
						token,
						body: {
							ops: [
								...patient.ops,
								{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: recipient, role: 'patient' } },
							],
						},
					})
				).status,
			).toBe(200);
			expect(
				(await w.call('POST', '/media/physio/viewer-invitations', { token, body: { partyId: recipient, email } }))
					.status,
			).toBe(204);
			const invitation = /[?&]invitation=([A-Za-z0-9_-]+)/.exec(api.mailer.last(email).text)![1];
			const challenge = await guest.call('POST', viewer + '/code', { body: { email, invitation } });
			expect(
				(await guest.call('POST', viewer + '/confirm', { body: { id: challenge.body.id, code: api.codeIn(email) } }))
					.status,
			).toBe(200);
		} else {
			const member = await api.member(admin, email, ['spitex.own.read']);
			recipient = (await owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow())
				.id;
			expect((await guest.call('POST', viewer + '/account', { token: member.token, body: {} })).status).toBe(200);
		}
		const endpoint = '/media/' + scope + '/recipients/' + recipient + '/plans',
			desk = await w.call('GET', endpoint, { token });
		expect(desk.status).toBe(200);
		expect(desk.body.options).toContainEqual({ kind: 'video', id: version, title: 'Erste Fassung' });
		const now = desk.body.today,
			planId = uuid(),
			body = {
				operationId: uuid(),
				planId,
				instruction: 'Nur für Empfänger',
				startsOn: now,
				through: addDays(now, 5),
				targets: [{ kind: 'video', id: version }],
			};
		const before = api.mailer.sent.length;
		const both = await Promise.all([
			w.call('POST', endpoint, { token, body }),
			api.client().call('POST', endpoint, { token, body }),
		]);
		expect(both.map((x) => [x.status, x.body])).toEqual([
			[204, null],
			[204, null],
		]);
		expect(api.mailer.sent).toHaveLength(before + 1);
		expect(api.mailer.last(email).text).not.toContain(body.instruction);
		const programs = async () => guest.call('GET', viewer + '/plans');
		expect((await programs()).body[0]).toMatchObject({
			id: planId,
			instruction: body.instruction,
			clips: [{ versionId: version, title: 'Erste Fassung' }],
		});
		let trainingId: string | undefined;
		if (scope === 'physio') {
			const path = viewer + '/plans/' + planId + '/training';
			const started = await guest.call('POST', path, { body: {} });
			expect(started.status).toBe(200);
			expect(started.body.trainingId).toBeTruthy();
			trainingId = started.body.trainingId;
			expect(
				(
					await guest.call('PUT', viewer + '/plans/' + planId + '/position', {
						body: { trainingId: started.body.trainingId, index: 0, seconds: 12 },
					})
				).status,
			).toBe(204);
			expect(
				(await guest.call('POST', path, { body: { resumeId: started.body.trainingId } })).body.position.seconds,
			).toBe(12);
			expect((await api.client().call('POST', path, { body: { resumeId: started.body.trainingId } })).status).toBe(401);
		}
		const viewerId = (await guest.call('GET', viewer)).body.viewerId;
		const play = () =>
			inScope(api.db, { tenantId: t, userId: null }, (tx) =>
				authorizeMediaPlayback(tx, { tenantId: t, scope, viewerId, versionId: version }, new Date()),
			);
		expect((await play()).allowed).toBe(true);
		const ticket = await guest.call('POST', '/public/media/' + t + '/' + scope + '/play', {
			body: { trainingId, versionId: version },
		});
		expect(ticket.status).toBe(200);
		const manifest = () => api.app.request(ticket.body.path + 'index.m3u8', { headers: { Cookie: guest.cookie! } });
		expect(await (await manifest()).text()).toBe('#EXTM3U');
		expect(
			(
				await guest.call('PUT', viewer + '/plans/' + planId + '/position', {
					body: { trainingId, index: 0, seconds: 14 },
				})
			).status,
		).toBe(204);
		expect((await programs()).body[0].position).toEqual({ index: 0, seconds: 14 });
		expect((await api.client().call('GET', viewer + '/plans')).status).toBe(401);
		expect((await api.client().call('GET', endpoint)).status).toBe(401);
		const resend = { operationId: uuid(), action: 'resend', revision: 1 };
		for (let n = 0; n < 2; n++)
			expect((await w.call('POST', endpoint + '/' + planId, { token, body: resend })).status).toBe(204);
		expect(api.mailer.sent).toHaveLength(before + 2);
		expect(
			(
				await w.call('POST', endpoint + '/' + planId, {
					token,
					body: { operationId: uuid(), action: 'extend', revision: 1, through: addDays(now, 8) },
				})
			).status,
		).toBe(204);
		const newVersion = await publish(2, 'Neuer Titel');
		expect((await programs()).body[0].clips[0].title).toBe('Erste Fassung');
		if (scope === 'physio') {
			const playlistId = uuid();
			const route = '/media/physio/editorial/playlist/' + playlistId;
			const entryId = uuid();
			async function release(repetitions: number, revision: number) {
				const draft = {
					...newEditorialDraft('Programm'),
					personalEligible: true,
					entries: [{ entryId, mediaVersionId: version, repetitions, pauseSeconds: 0 }],
				};
				expect((await w.call('PUT', route, { token, body: { revision, draft } })).status).toBe(200);
				const result = await w.call('POST', route + '/publish', { token, body: { revision: revision + 1 } });
				expect(result.status).toBe(200);
				return result.body.currentVersionId as string;
			}
			const previous = await release(2, 0);
			const extra = uuid();
			expect(
				(
					await w.call('POST', endpoint, {
						token,
						body: {
							...body,
							operationId: uuid(),
							planId: extra,
							targets: [
								{ kind: 'video', id: newVersion },
								{ kind: 'playlist', id: previous },
							],
						},
					})
				).status,
			).toBe(204);
			const training = viewer + '/plans/' + extra + '/training';
			const running = await guest.call('POST', training, { body: {} });
			expect(running.status).toBe(200);
			const next = await release(5, 2);
			const updates = await w.call('GET', '/media/physio/playlists/' + playlistId + '/updates', { token });
			expect(updates.status).toBe(200);
			expect(updates.body.items).toMatchObject([{ planId: extra, previous, revision: 1 }]);
			const replace = { operationId: uuid(), action: 'updatePlaylist', previous, next, revision: 1 };
			expect((await w.call('POST', endpoint + '/' + extra, { token, body: replace })).status).toBe(204);
			expect(
				(await w.call('POST', endpoint + '/' + extra, { token, body: { ...replace, operationId: uuid() } })).status,
			).toBe(409);
			const continued = await guest.call('POST', training, { body: { resumeId: running.body.trainingId } });
			expect(continued.body.clips[1].repetitions).toBe(2);
			// A suspension covers every revision, including a different exercise later in the pinned training.
			const block = async (blocked: boolean, revision: number) => {
				const result = await w.call('PUT', route + '/blocked', { token, body: { revision, blocked } });
				expect(result.body.blocked).toBe(blocked);
			};
			const resume = () => guest.call('POST', training, { body: { resumeId: running.body.trainingId } });
			await block(true, 4);
			expect((await resume()).status).toBe(403);
			await block(false, 5);
			expect((await resume()).body.clips[1].repetitions).toBe(2);
			expect(
				(
					await guest.call('PUT', viewer + '/plans/' + extra + '/position', {
						body: { trainingId: running.body.trainingId, index: 1, seconds: 7 },
					})
				).status,
			).toBe(204);
			await block(true, 6);
			const visible = (await programs()).body.find((program: { id: string }) => program.id === extra);
			expect(visible.clips).toMatchObject([{ versionId: newVersion }]);
			expect(visible).not.toHaveProperty('resumeClip');
			expect(visible).not.toHaveProperty('trainingId');
			expect(visible.position).toBeNull();
			expect(JSON.stringify(visible)).not.toContain(previous);
			await block(false, 7);
			expect((await resume()).body.position).toEqual({ index: 1, seconds: 7 });
			const updated = await guest.call('POST', training, { body: {} });
			expect(updated.body).toMatchObject({
				instruction: body.instruction,
				through: body.through,
				clips: [{ versionId: newVersion }, { entryId, repetitions: 5 }],
			});
			expect(
				(
					await w.call('POST', endpoint + '/' + extra, {
						token,
						body: { operationId: uuid(), action: 'revoke', revision: 2 },
					})
				).status,
			).toBe(204);
		}
		const replaced = {
			...body,
			operationId: uuid(),
			planId: uuid(),
			targets: [{ kind: 'video', id: newVersion }],
			replaces: { planId, revision: 2 },
		};
		expect((await w.call('POST', endpoint, { token, body: replaced })).status).toBe(204);
		expect((await programs()).body).toHaveLength(1);
		expect((await programs()).body[0].clips[0].title).toBe('Neuer Titel');
		expect((await play()).allowed).toBe(false);
		expect((await manifest()).status).toBe(403);
		if (scope === 'physio') {
			// The patient's address changes: the desk stays usable and the plan can still be withdrawn.
			await owner
				.updateTable('party_contact_points')
				.set({ value: 'neue-adresse@example.test' })
				.where('partyId', '=', recipient)
				.where('channel', '=', 'email')
				.execute();
			const stale = await w.call('GET', endpoint, { token });
			expect(stale.status).toBe(200);
			expect(stale.body.verified).toBe(false);
			expect(stale.body.plans.filter((p: { revoked: boolean }) => !p.revoked)).toHaveLength(1);
			const resendStale = { operationId: uuid(), action: 'resend', revision: 1 };
			expect((await w.call('POST', endpoint + '/' + replaced.planId, { token, body: resendStale })).status).toBe(409);
		}
		expect(
			(
				await w.call('POST', endpoint + '/' + replaced.planId, {
					token,
					body: { operationId: uuid(), action: 'revoke', revision: 1 },
				})
			).status,
		).toBe(204);
		if (scope === 'physio')
			expect((await w.call('GET', endpoint, { token })).body.plans.every((p: { revoked: boolean }) => p.revoked)).toBe(
				true,
			);
		else expect((await programs()).body).toEqual([]);
	});
