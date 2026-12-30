import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { clientTables } from '../../../packages/sync-schema/src/client-schema.ts';
import { renderAccessRules } from './access.mjs';
import { writeModels } from './models.mjs';
import { writeDomainFixtures } from './domain-fixtures.mjs';
import { renderMobileSchema } from './schema.mjs';
import { renderMobileStrings } from './strings.mjs';

const root = new URL('../../../', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));

writeModels(read('packages/contracts/openapi.json').paths, emit);
writeDomainFixtures(emit);
emit('domain/session/permissions.g.dart', renderAccessRules());
emit('l10n/strings.g.dart', renderMobileStrings(read('localization/product-catalog.json')));
emit('data/local/schema.g.dart', renderMobileSchema(clientTables));

function emit(name, value) {
	const path = new URL('apps/mobile/lib/' + name, root);
	if (process.argv.includes('--check')) {
		if (readFileSync(path, 'utf8') !== value)
			throw Error('Regenerate ' + name + ' with node apps/mobile/tool/generate.mjs');
	} else {
		mkdirSync(new URL('.', path), { recursive: true });
		writeFileSync(path, value);
	}
}
