import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { clientTables } from '../src/client-schema.ts';

const tables = clientTables.map(({ name, columns, tenantIndex }) => {
	const lines = columns.map((field) => `\t${field.name}: column.${field.type},`);
	if (!tenantIndex) return `export const ${name} = new Table({\n${lines.join('\n')}\n});`;
	return `export const ${name} = new Table(\n\t{\n${lines.map((line) => `\t${line}`).join('\n')}\n\t},\n\t{ indexes: { tenant: ['tenant_id'] } },\n);`;
});

const output = `// Generated from src/tables.ts by \`pnpm --filter @clinks/sync-schema generate\`. DO NOT EDIT.
import { column, Schema, Table } from '@powersync/common';

${tables.join('\n\n')}

export const powerSyncSchema = new Schema({ ${clientTables.map((table) => table.name).join(', ')} });
`;

const target = fileURLToPath(new URL('../src/powersync-schema.generated.ts', import.meta.url));
if (process.argv.includes('--check')) {
	if ((await readFile(target, 'utf8').catch(() => '')) !== output) {
		console.error(
			'src/powersync-schema.generated.ts is out of date: run `pnpm --filter @clinks/sync-schema generate`.',
		);
		process.exit(1);
	}
} else {
	await writeFile(target, output);
}
