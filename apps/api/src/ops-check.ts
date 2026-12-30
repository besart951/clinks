/**
 * Preflight before go-live: checks the private environment files of a deployment, then (unless --offline) the
 * services they point to. Messages are German, for the operator. Exit status 1 when anything must be fixed.
 *
 *   pnpm ops:check -- --config-dir /etc/clinks [--offline | --read-only]
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { preflight } from './ops/preflight.ts';
import { readEnvFiles } from './ops/env.ts';
import { report } from './ops/result.ts';
import { connectionChecks } from './ops/connections.ts';

export { connectionChecks, readEnvFiles, report };
export type { EnvFiles } from './ops/env.ts';
export type { Check, Status } from './ops/result.ts';
export { configChecks } from './ops/config.ts';
if (import.meta.main) {
	// `pnpm ops:check -- …` hands the `--` through.
	const args = process.argv.slice(2).filter((arg) => arg !== '--');
	const { values } = parseArgs({
		args,
		options: { 'config-dir': { type: 'string' }, offline: { type: 'boolean' }, 'read-only': { type: 'boolean' } },
	});
	const given = values['config-dir'] ?? process.env.CONFIG_DIR;
	if (!given) {
		console.error('Bitte den Ordner mit api.env, collab.env und powersync.env angeben: --config-dir /pfad');
		process.exit(2);
	}
	// pnpm runs the script inside apps/api; relative paths mean the folder the operator called it from.
	const dir = resolve(process.env.INIT_CWD ?? '.', given);

	const checks = await preflight(
		dir,
		await readEnvFiles(dir),
		{ offline: values.offline, readOnly: values['read-only'] },
		connectionChecks,
	);
	console.log(report(checks));
	process.exit(checks.some((check) => check.status === 'fail') ? 1 : 0);
}
