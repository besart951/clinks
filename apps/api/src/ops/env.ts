import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

export interface EnvFiles {
	api: Record<string, string | undefined>;
	collab: Record<string, string | undefined>;
	powersync: Record<string, string | undefined>;
}

const files = ['api', 'collab', 'powersync'] as const;

export async function readEnvFiles(dir: string): Promise<{ env: EnvFiles; missing: string[] }> {
	const env: EnvFiles = { api: {}, collab: {}, powersync: {} };
	const missing: string[] = [];
	for (const name of files) {
		try {
			env[name] = parseEnv(await readFile(join(dir, `${name}.env`), 'utf8'));
		} catch {
			missing.push(`${name}.env`);
		}
	}
	return { env, missing };
}

export type Settings = EnvFiles['api'];
