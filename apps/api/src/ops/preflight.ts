import type { EnvFiles } from './env.ts';
import type { Check } from './result.ts';
import { configChecks } from './config.ts';

type CheckConnections = (env: EnvFiles, options: { readOnly: boolean }) => Promise<Check[]>;
export async function preflight(
	dir: string,
	{ env, missing }: { env: EnvFiles; missing: readonly string[] },
	{ offline = false, readOnly = false }: { offline?: boolean; readOnly?: boolean },
	connect: CheckConnections,
): Promise<Check[]> {
	const checks: Check[] = missing.map((name) => ({
		group: 'Dateien',
		status: 'fail',
		text: `${name} fehlt in ${dir}`,
		hint: `Vorlage: infra/production/env/${name}.example`,
	}));
	checks.push(...configChecks(env));
	if (offline)
		checks.push({
			group: 'Prüfumfang',
			status: 'warn',
			text: 'Offline geprüft. Die Verbindungen zu den Diensten sind ungeprüft.',
		});
	else checks.push(...(await connect(env, { readOnly })));
	return checks;
}
