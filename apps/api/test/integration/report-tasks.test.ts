import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { uuid } from '../../src/crypto.ts';
import { processReportTasks } from '../../src/services/spitex/report-tasks.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let first: Awaited<ReturnType<Api['administrator']>>;
let second: typeof first;
let alice: string;
let bob: string;
const end = new Date(Date.now() - 60 * 60_000);
const due = new Date(end.getTime() + 24 * 60 * 60_000);
const run = (now = due) => processReportTasks({ db: api.db, now: () => now });
const user = async (email: string) =>
	(await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
beforeAll(async () => {
	api = await startApi();
	first = await api.administrator('a-office@example.ch', 'A');
	second = await api.administrator('b-office@example.ch', 'B');
	alice = await user('a-office@example.ch');
	bob = await user('b-office@example.ch');
});
afterAll(async () => {
	await api?.stop();
});
function write(token: string, table: string, id: string, data: Record<string, unknown>, op = 'PUT') {
	return api.client().call('POST', '/sync/write', { token, body: { ops: [{ op, table, id, data }] } });
}
async function client(tenantId = first.tenantId) {
	const id = uuid();
	await api.owner
		.insertInto('parties')
		.values({ id, tenantId, kind: 'person', displayName: 'Vertraulicher Name' })
		.execute();
	return id;
}
async function visit(partyId: string, assignee: string | null = alice, token = first.token) {
	const id = uuid();
	const response = await write(token, 'appointments', id, {
		title: 'Vertrauliche Behandlung',
		kind: 'spitex',
		service: 'basic_care',
		status: 'done',
		party_id: partyId,
		assignee_id: assignee,
		starts_at: new Date(end.getTime() - 30 * 60_000).toISOString(),
		ends_at: end.toISOString(),
		location: 'Privat',
		notes: 'Diagnose',
	});
	assert.equal(response.status, 200, JSON.stringify(response.body));
	return id;
}
async function note(partyId: string, appointmentId: string | null) {
	const response = await write(first.token, 'spitex_notes', uuid(), {
		kind: 'spitex',
		author_id: alice,
		party_id: partyId,
		appointment_id: appointmentId,
		date: calendarDateIn(new Date(end.getTime() - 30 * 60_000).toISOString(), 'Europe/Zurich'),
		assessment: 'Vertraulich',
		objective: '',
		subjective: '',
		plan: '',
	});
	assert.equal(response.status, 200, JSON.stringify(response.body));
}
const tasks = (visitId: string) =>
	api.owner.selectFrom('tasks').selectAll().where('reportVisitId', '=', visitId).execute();
const visible = (tenantId: string, userId: string, id: string) =>
	inScope(api.db, { tenantId, userId }, (tx) => tx.selectFrom('tasks').select('id').where('id', '=', id).execute());
const patch = async (id: string, data: Record<string, unknown>) => {
	const response = await write(first.token, 'appointments', id, data, 'PATCH');
	assert.equal(response.status, 200, JSON.stringify(response.body));
};
describe('private report tasks', () => {
	it('waits 24h, creates once, then closes only the matching reminder after a late sync or cancellation', async () => {
		const party = await client();
		const a = await visit(party);
		const b = await visit(party);
		const manual = uuid();
		const result = await write(first.token, 'tasks', manual, {
			title: 'Dokumentation ergänzen',
			description: '',
			status: 'todo',
			priority: 'medium',
			assignee_ids: JSON.stringify([alice]),
			labels: '[]',
			sort_order: 0,
			checklist: '[]',
			report_visit_id: a,
			report_recipient_id: alice,
		});
		assert.equal(result.status, 200, JSON.stringify(result.body));
		await run(new Date(due.getTime() - 1));
		assert.deepEqual(await tasks(a), []);
		await Promise.all([run(), run()]);
		const rows = await tasks(a);
		assert.equal(rows.length, 1);
		const [task] = rows;
		assert.equal(task.title, 'Dokumentation ergänzen');
		assert.equal(task.description, '');
		assert.equal(task.partyId, null);
		assert.equal(
			(
				await write(first.token, 'task_comments', uuid(), {
					target: JSON.stringify({ kind: 'task', id: task.id }),
					body: 'Keine Freigabe',
					author_id: alice,
					mentions: '[]',
				})
			).status,
			400,
		);
		assert.deepEqual(task.assigneeIds, [alice]);
		assert.equal((await visible(first.tenantId, alice, task.id)).length, 1);
		assert.deepEqual(await visible(second.tenantId, bob, task.id), []);
		assert.equal(
			(await write(first.token, 'tasks', task.id, { description: 'Klinische Angabe' }, 'PATCH')).status,
			403,
		);
		assert.equal((await write(first.token, 'tasks', task.id, {}, 'DELETE')).status, 403);
		await note(party, a);
		await run();
		assert.equal((await tasks(a))[0].status, 'done');
		assert.equal((await tasks(b))[0].status, 'todo');
		await patch(b, { status: 'cancelled' });
		await run();
		assert.equal((await tasks(b))[0].status, 'done');
		const unchanged = await api.owner
			.selectFrom('tasks')
			.selectAll()
			.where('id', '=', manual)
			.executeTakeFirstOrThrow();
		assert.equal(unchanged.reportVisitId, null);
		assert.equal(unchanged.status, 'todo');
		const audit = await api.owner
			.selectFrom('audit')
			.select('action')
			.where('target', '=', task.id)
			.orderBy('action')
			.execute();
		assert.deepEqual(
			audit.map((r) => r.action),
			['task.created', 'task.updated'],
		);
	});

	it('skips a linked report, uncertain history, missing recipients, restricted roles and a disabled Planner', async () => {
		const linked = await client();
		const a = await visit(linked);
		await note(linked, a);
		const unclear = await client();
		const b = await visit(unclear);
		await note(unclear, null);
		await api.member(first, 'care@example.ch', ['calendar.read', 'spitex.read', 'spitex.write']);
		const c = await visit(await client(), await user('care@example.ch'));
		const d = await visit(await client(), null);
		await api.owner
			.updateTable('tenants')
			.set({ enabledModules: ['spitex'] })
			.where('id', '=', second.tenantId)
			.execute();
		const e = await visit(await client(second.tenantId), bob, second.token);
		await run();
		for (const id of [a, b, c, d, e]) assert.deepEqual(await tasks(id), []);
	});

	it('keeps two offices separate and withdraws a task when a late unlinked note makes attribution unclear', async () => {
		await api.owner
			.updateTable('tenants')
			.set({ enabledModules: ['spitex', 'planner'] })
			.where('id', '=', second.tenantId)
			.execute();
		const party = await client();
		const a = await visit(party);
		const b = await visit(await client(second.tenantId), bob, second.token);
		await run();
		const [other] = await tasks(b);
		assert.equal(other.reportRecipientId, bob);
		assert.deepEqual(await visible(first.tenantId, alice, other.id), []);
		await note(party, null);
		await run();
		assert.equal((await tasks(a))[0].status, 'done');
		assert.equal((await tasks(b))[0].status, 'todo');
		assert.equal((await visible(second.tenantId, bob, other.id)).length, 1);
	});

	it('moves one reminder to an authorised reader, revokes the old link and preserves manual completion', async () => {
		const id = await visit(await client());
		await run();
		const [task] = await tasks(id);
		const other = await api.member(first, 'second-care@example.ch', [
			'calendar.read',
			'spitex.read',
			'spitex.write',
			'planner.read',
		]);
		const person = await user('second-care@example.ch');
		assert.deepEqual(await visible(first.tenantId, person, task.id), []);
		await patch(id, { assignee_id: person });
		assert.deepEqual(await visible(first.tenantId, alice, task.id), []);
		await run();
		assert.deepEqual(await visible(first.tenantId, person, task.id), [{ id: task.id }]);
		assert.equal((await write(other.token, 'tasks', task.id, { status: 'done' }, 'PATCH')).status, 403);
		await patch(id, { assignee_id: alice });
		await run();
		assert.equal((await write(first.token, 'tasks', task.id, { status: 'done' }, 'PATCH')).status, 200);
		await patch(id, { service: 'assessment' });
		await run();
		assert.deepEqual(
			(await tasks(id)).map((row) => row.status),
			['done'],
		);
	});
});
