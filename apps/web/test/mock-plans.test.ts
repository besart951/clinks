import { expect, it, vi } from 'vitest';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { newId } from '@clinks/domain/ids';
import { readWorkspace } from '../src/lib/data/database.ts';
import { demoMediaEditorial } from '../src/lib/demo/media/editorial.ts';
import { mockPlanDesk } from '../src/lib/demo/media/plans.ts';
import { mockMediaViewer } from '../src/lib/demo/media/viewer.ts';
import { demoRecordStore } from '../src/lib/demo/record-store.ts';
import { setup } from './support/demo.ts';

const scope = 'physio';

async function fixture() {
	const { db, as, context, storage } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const tenantId = context.tenantId()!;
	const { partyId } = db.table('partyRoles').find((row) => row.tenantId === tenantId && row.role === 'patient')!;
	const point = db
		.table('partyContactPoints')
		.find((row) => row.tenantId === tenantId && row.partyId === partyId && row.channel === 'email')!;
	const clock = { value: Date.parse('2027-04-04T22:10:00Z') };
	const source = { records: demoRecordStore(storage, context.localize), now: () => clock.value };
	db.table('mediaSettings').push({
		id: newId(),
		tenantId,
		scope,
		settings: { ...emptyLibrarySettings(), personalAssignments: true },
	});
	const library = demoMediaEditorial(db, context, source);
	await library.examples!();
	const staff = mockPlanDesk(db, context, source);
	const viewer = mockMediaViewer(
		{ tenantId, scope },
		{ t: context.localize, locale: () => 'de-CH' },
		() => readWorkspace(storage),
		source,
	);
	const email = point.value.trim().toLowerCase();
	const invitation = new URL((await staff.invite(partyId, email))!, 'https://demo.invalid').searchParams.get(
		'invitation',
	)!;
	const { id } = await viewer.code(email, invitation);
	await viewer.confirm(id, '000000');
	const read = () => staff.desk(scope, partyId);
	const desk = await read();
	expect(desk.verified).toBe(true);
	expect(desk.today).toEqual('2027-04-05');
	const { id: target, kind } = desk.options[0];
	const input = {
		operationId: newId<string>(),
		planId: newId<string>(),
		startsOn: desk.today,
		through: '2027-04-15',
		targets: [{ id: target, kind }],
		instruction: '  Übung  ',
	};
	const issue = () => staff.save(scope, partyId, input);
	return { library, db, point, input, partyId, issue, read, viewer, staff, clock, storage, email, tenantId };
}

it('deduplicates a delivery, keeps position writes separate, and allows revocation after an address change', async () => {
	const { db, point, input, partyId, issue, read, viewer, staff } = await fixture();
	await issue();
	await issue();
	expect((await read()).plans).toHaveLength(1);
	expect(await viewer.plans()).toMatchObject([{ id: input.planId, instruction: 'Übung' }]);
	await viewer.position(input.planId, { index: 0, seconds: 2 });
	expect((await viewer.plans())[0].position).toEqual({ index: 0, seconds: 2 });
	point.value = 'new@example.ch';
	db.touch('partyContactPoints');
	expect((await read()).verified).toBe(false);
	await expect(
		staff.change(scope, partyId, input.planId, { action: 'resend', revision: 1, operationId: newId() }),
	).rejects.toMatchObject({ code: 'conflict' });
	const revoke = { action: 'revoke' as const, revision: 1, operationId: newId<string>() };
	await staff.change(scope, partyId, input.planId, revoke);
	await staff.change(scope, partyId, input.planId, revoke);
	expect((await read()).plans[0]).toMatchObject({ revoked: true, revision: 2 });
});
it('rejects ambiguous addresses and ignores foreign tenants when checking a patient', async () => {
	const { db, point, partyId, issue, read, staff, email, tenantId } = await fixture();
	const other = db.table('parties').find((p) => p.tenantId === tenantId && p.id !== partyId && !p.archived)!;
	const duplicate = { ...point, partyId: other.id, tenantId: db.table('tenants').find((t) => t.id !== tenantId)!.id };
	db.table('partyContactPoints').push(duplicate);
	expect((await read()).verified).toBe(true);
	duplicate.tenantId = tenantId;
	expect((await read()).verified).toBe(false);
	await expect(staff.invite(partyId, email)).rejects.toMatchObject({ serverCode: 'error.media_viewer.address' });
	await expect(issue()).rejects.toMatchObject({ code: 'conflict' });
});
it('does not rewrite the workspace from a public viewer and expires the link session', async () => {
	const { issue, viewer, clock, storage } = await fixture();
	await issue();
	const spy = vi.spyOn(storage, 'setItem');
	expect(await viewer.current()).toMatchObject({ linkedPatient: true });
	expect(await viewer.plans()).toHaveLength(1);
	expect(spy).not.toHaveBeenCalled();
	clock.value += 8 * 3600000;
	expect(await viewer.current()).toBeNull();
	await expect(viewer.plans()).rejects.toMatchObject({ code: 'unauthorized' });
});
it('counts an assigned plan without linking to an archived patient', async () => {
	const { library, db, partyId, input, issue } = await fixture();
	await issue();
	const version = (await library.list(scope)).published.find((v) => v.id === input.targets[0].id)!;
	const affected = () => library.affected(scope, version.kind, version.ownerId);
	expect(await affected()).toMatchObject({ count: 1, links: [{ recipientId: partyId, planId: input.planId }] });
	db.table('parties').find((row) => row.id === partyId)!.archived = true;
	expect(await affected()).toMatchObject({ count: 1, links: [] });
});

it('does not open a different patient profile under an earlier viewer session', async () => {
	const { viewer, storage, email, tenantId } = await fixture();
	const key = 'clinks.demo.media-viewer.' + tenantId + '.physio.profile:' + email;
	storage.setItem(key, JSON.stringify({ viewerId: newId(), partyId: null }));
	expect(await viewer.current()).toBeNull();
	await expect(viewer.plans()).rejects.toMatchObject({ code: 'unauthorized' });
});
it('checks the module and recipient again when reopening a saved assignment', async () => {
	const { viewer, tenantId, db } = await fixture();
	await db.request(() => {
		const tenant = db.table('tenants').find((t) => t.id === tenantId)!;
		tenant.enabledModules = tenant.enabledModules.filter((module) => module !== 'physio');
	}, ['tenants']);
	await expect(viewer.plans()).rejects.toMatchObject({ code: 'not_found' });
});
it('keeps an expired or exhausted code from opening a portal', async () => {
	const { clock, viewer, email } = await fixture();
	await viewer.logout();
	const old = await viewer.code(email);
	clock.value += 600000;
	await expect(viewer.confirm(old.id, '000000')).rejects.toMatchObject({ code: 'validation' });
	const challenge = await viewer.code(email);
	for (let i = 0; i < 5; i++)
		await expect(viewer.confirm(challenge.id, '111111')).rejects.toMatchObject({ code: 'validation' });
	await expect(viewer.confirm(challenge.id, '000000')).rejects.toMatchObject({ code: 'validation' });
	expect(await viewer.current()).toBeNull();
});
it('reports a storage failure instead of acknowledging a lost plan, and can retry the operation', async () => {
	const { storage, issue, read, viewer } = await fixture();
	storage.limit = 1;
	await expect(issue()).rejects.toMatchObject({ code: 'storage_full' });
	expect((await read()).plans).toHaveLength(0);
	storage.limit = Infinity;
	await issue();
	expect(await viewer.plans()).toHaveLength(1);
});
it('keeps the invitation usable if the session cannot be stored', async () => {
	const { storage, staff, viewer, email, partyId } = await fixture();
	await viewer.logout();
	const link = await staff.invite(partyId, email);
	const invite = new URL(link!, 'https://demo.invalid').searchParams.get('invitation')!;
	const { id } = await viewer.code(email, invite);
	storage.limit = 1;
	await expect(viewer.confirm(id, '000000')).rejects.toMatchObject({ code: 'storage_full' });
	expect(await viewer.current()).toBeNull();
	storage.limit = Infinity;
	const next = await viewer.code(email, invite);
	await expect(viewer.confirm(next.id, '000000')).resolves.toMatchObject({ linkedPatient: true });
});

it('hides withdrawn plan targets and never applies their progress to a different exercise', async () => {
	const { library, issue, viewer, read, input } = await fixture();
	const desk = await read();
	const videos = desk.options.filter((o) => o.kind === 'video').slice(0, 2);
	input.targets = videos.map(({ kind, id }) => ({ kind, id }));
	await issue();
	await viewer.position(input.planId, { index: 0, seconds: 7 });
	const video = (await library.list(scope)).published.find((v) => v.id === videos[0].id)!;
	const saved = await library.block(scope, 'video', video.ownerId, 1, true);
	const [plan] = await viewer.plans();
	expect(plan.clips).toMatchObject([{ versionId: videos[1].id }]);
	expect(plan.targets.map((t) => t.id)).toEqual([videos[1].id]);
	expect(plan.position).toBeNull();
	expect(JSON.stringify(plan)).not.toContain(videos[0].id);
	expect((await read()).plans[0].targets).toHaveLength(2);
	await library.block(scope, 'video', video.ownerId, saved.revision, false);
	expect((await viewer.plans())[0].position).toEqual({ index: 0, seconds: 7 });
});
