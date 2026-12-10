import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { ClientErrorReport } from '@clinks/contracts/client-errors';
import { ApiError } from '../src/lib/data/api-error.ts';
import { describeError, errorReporter, routePattern } from '../src/lib/data/error-log.ts';
import { demoErrorLog } from '../src/lib/demo/error-log.ts';

describe('the error log', () => {
	it('names the route without what identifies a record', () => {
		assert.equal(routePattern('#/physio/01a1f6e5-87ab-7f14-8451-44fc50025d2c?tab=notes'), '/physio/:id');
		assert.equal(routePattern('#/invitation/abcdefghijklmnopqrstuvwxyz0123456789'), '/invitation/:token');
		assert.equal(routePattern('#/calendar?view=team&mine=1'), '/calendar');
		assert.equal(routePattern(''), '');
	});

	it('describes a fault by name, message and stack, and nothing of the person', () => {
		const fault = new TypeError("Cannot read properties of undefined (reading 'name')");
		const report = describeError(fault, '#/spitex/clients/01a1f6e5-87ab-7f14-8451-44fc50025d2c', 'v1')!;
		assert.deepEqual(Object.keys(report).sort(), ['message', 'path', 'stack', 'version']);
		assert.equal(report.message, "TypeError: Cannot read properties of undefined (reading 'name')");
		assert.equal(report.path, '/spitex/clients/:id');
		assert.match(report.stack!, /error-log\.test/);
		assert.equal(describeError('plain text', '#/', 'v1')!.message, 'plain text');
	});

	it('leaves out what the app shows to the person anyway, and what says nothing', () => {
		assert.equal(describeError(new ApiError('offline', 'Keine Verbindung'), '#/', 'v1'), null);
		assert.equal(describeError(null, '#/', 'v1'), null);
		assert.equal(describeError('  ', '#/', 'v1'), null);
	});

	it('reports each fault once per start, at most twenty, and survives a failing report', async () => {
		const sent: ClientErrorReport[] = [];
		const report = errorReporter(async (fault) => {
			sent.push(fault);
			throw new Error('the log is down');
		}, 'v1');
		report(new Error('first'));
		report(new Error('first'));
		for (let i = 0; i < 30; i++) report(new Error('fault ' + i));
		await new Promise((resolve) => setTimeout(resolve));
		assert.equal(sent.length, 20);
		assert.equal(sent[0].message, 'Error: first');
	});

	it('the demo groups what it was told like the API', async () => {
		const log = demoErrorLog('demo-1');
		log.report(new RangeError('Invalid time value'));
		await new Promise((resolve) => setTimeout(resolve));
		const [group] = await log.list();
		assert.equal(group.message, 'RangeError: Invalid time value');
		assert.deepEqual([group.count, group.version], [1, 'demo-1']);
	});
});
