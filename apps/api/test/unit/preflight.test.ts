import { expect, it, vi } from 'vitest';
import { preflight } from '../../src/ops/preflight.ts';
import { runProbes } from '../../src/ops/probes.ts';
import { report } from '../../src/ops/result.ts';

const files = { env: { api: {}, collab: {}, powersync: {} }, missing: ['api.env'] };

it('keeps all service probes offline even if read-only was supplied too', async () => {
	const connect = vi.fn(async () => []);
	const checks = await preflight('/example', files, { offline: true, readOnly: true }, connect);
	expect(connect).not.toHaveBeenCalled();
	expect(checks[0]).toMatchObject({ text: 'api.env fehlt in /example', status: 'fail' });
	expect(checks.at(-1)).toMatchObject({ group: 'Prüfumfang', status: 'warn' });
});
it.each([true, false])('passes readOnly=%s unchanged to the connection checks', async (readOnly) => {
	const connect = vi.fn(async () => []);
	await preflight('/example', files, { readOnly }, connect);
	expect(connect).toHaveBeenCalledExactlyOnceWith(files.env, { readOnly });
});
it('continues after an adapter fails to initialize without exposing its connection string', async () => {
	const checks = await runProbes([
		{
			group: 'First',
			run: async () => {
				throw new Error('test-connection-secret');
			},
		},
		{
			group: 'Next',
			run: async (result) => {
				result.push({ group: 'Next', status: 'ok', text: 'Success' });
			},
		},
	]);
	expect(checks.map((check) => [check.group, check.status])).toEqual([
		['First', 'fail'],
		['Next', 'ok'],
	]);
	expect(report(checks)).not.toContain('test-connection-secret');
});
