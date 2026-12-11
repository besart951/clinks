import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { pruneClientErrors } from '../../src/services/client-errors.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

const fault = {
	message: "TypeError: Cannot read properties of undefined (reading 'name')",
	stack: 'TypeError: Cannot read properties of undefined\n    at render (app.js:10:5)\n    at flush (app.js:20:1)',
	path: '/physio/:id',
	version: '2026-12-10a',
};

it('groups the web app’s unhandled errors and shows them to super administrators only', async () => {
	// Anyone can report, also before sign-in; the answer says nothing.
	const device = api.client();
	const report = (body: unknown, from = device) => from.call('POST', '/client-errors', { body });
	const first = await report(fault);
	assert.equal(first.status, 204);
	assert.equal(first.body, null);
	// The same fault from another device and deeper in the stack counts as the same one.
	await report(
		{ ...fault, stack: fault.stack + '\n    at other (app.js:99:9)', path: '/spitex/clients/:id' },
		api.client(),
	);
	// Another app version and another fault are listed on their own.
	await report({ ...fault, version: '2026-12-11a' });
	await report({ message: 'RangeError: Invalid time value' });
	// Too long is cut, not refused; too long for the wire is refused.
	assert.equal((await report({ message: 'x'.repeat(2_000), stack: 'y'.repeat(20_000) })).status, 204);
	assert.equal((await report({ message: 'x'.repeat(2_001) })).status, 400);
	assert.equal((await report({ message: 'x', user: 'anna' })).status, 400);

	const admin = await api.administrator('errors-admin@example.ch', 'Fehler AG');
	const list = () => admin.browser.call('GET', '/platform/client-errors', { token: admin.token });
	assert.equal((await list()).status, 403);
	assert.equal((await api.client().call('GET', '/platform/client-errors')).status, 401);
	await api.owner
		.updateTable('users')
		.set({ globalRole: 'super_administrator' })
		.where('email', '=', 'errors-admin@example.ch')
		.execute();
	const listed = await list();
	assert.equal(listed.status, 200);
	const groups = listed.body as { message: string; version: string; count: number; path: string; stack: string }[];
	assert.equal(groups.length, 4);
	const grouped = groups.find((group) => group.version === fault.version && group.message === fault.message)!;
	assert.equal(grouped.count, 2);
	assert.equal(grouped.path, '/spitex/clients/:id');
	assert.equal(groups.find((group) => group.version === '2026-12-11a')!.count, 1);
	const cut = groups.find((group) => group.message.startsWith('xxx'))!;
	assert.equal(cut.message.length, 500);
	assert.equal(cut.stack.length, 4_000);

	// One address cannot flood the log.
	const noisy = api.client();
	const answers = [];
	for (let i = 0; i < 31; i++) answers.push((await report({ message: 'flood ' + i }, noisy)).status);
	assert.deepEqual([answers[29], answers[30]], [204, 429]);

	// Faults not seen for 90 days leave the list.
	assert.equal(await pruneClientErrors(api.db, new Date(Date.now() + 91 * 24 * 60 * 60_000)), 34);
	assert.deepEqual((await list()).body, []);
});
