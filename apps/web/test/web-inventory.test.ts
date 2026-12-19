import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const docs = fileURLToPath(new URL('../../../docs/design-system/', import.meta.url));
const inventory = readFileSync(join(docs, 'web-inventar.md'), 'utf8');
const rowsByKey = inventory.split('\n').flatMap((row) => {
	const key = /^\|\s*`([^`]+)`\s*\|/u.exec(row)?.[1];
	return key ? [[key, row] as const] : [];
});
const entries = new Map(rowsByKey);
const sources = readdirSync(root, { recursive: true, withFileTypes: true })
	.filter((file) => file.isFile() && file.name.endsWith('.svelte'))
	.map((file) => join(file.parentPath, file.name));
const filename = (file: string) => relative(root, file).split(sep).join('/');
it('tracks page routes, embedded booking and dialog entry points in the visual inventory', () => {
	const widget = 'embed/book/index.html';
	assert.ok(existsSync(join(root, '..', widget)), widget);
	const expected = new Set([widget]);
	for (const file of sources) {
		const path = filename(file);
		if (path.startsWith('routes/') && path.endsWith('/+page.svelte')) {
			const parts = path
				.split('/')
				.slice(1, -1)
				.filter((p) => !p.startsWith('('));
			expected.add('/' + parts.join('/'));
		}
		const source = readFileSync(file, 'utf8');
		if (
			/<(?:(?:D|Sheet|Dialog|AlertDialog)\.(?:Root|Content)|dialog|Command\.Dialog|Sidebar\.Root)\b|role="(?:alert)?dialog"/u.test(
				source,
			)
		)
			expected.add(path);
	}
	assert.deepEqual(
		[...expected].filter((key) => !entries.has(key)).sort(),
		[],
		'Add new views and dialog components to docs/design-system/web-inventar.md',
	);
	// The inventory also contains panels delegated to a dialog and upcoming components in parallel PRs.
	assert.deepEqual(
		[...entries.keys()].filter((key) => !key.endsWith('.svelte') && !expected.has(key)).sort(),
		[],
		'Remove obsolete routes from docs/design-system/web-inventar.md',
	);
});

it('links each inventory row to an issue and pictures at desktop and phone widths', () => {
	assert.equal(entries.size, rowsByKey.length, 'Duplicate route or dialog in web-inventar.md');
	for (const [key, row] of entries) {
		assert.match(row, /\/issues\/\d+/u, key);
		for (const width of [1440, 390]) {
			const image = row.match(
				new RegExp('\\[' + width + '(?: px)?\\]\\((review/\\d+/[\\w-]+-' + width + '\\.webp)\\)', 'u'),
			)?.[1];
			assert.ok(image, key + ' at ' + width + ' px');
		}
	}
});

it('keeps the additional journeys paired and checks every local picture link', () => {
	const journeys = inventory.split('## Zusätzliche Abläufe')[1]?.split('## ')[0] ?? '';
	const rows = journeys.split('\n').filter((line) => line.startsWith('| ') && line.includes('.webp'));
	assert.ok(rows.length, 'Expected additional journeys');
	for (const row of rows) {
		const [, area, desktop, phone] = row.split('|');
		const labels = (cell: string, width: number) =>
			Array.from(cell.matchAll(/\[([^\]]+)\]\(([^)]+)\)/gu), ([, name, link]) => {
				assert.ok(link?.endsWith('-' + width + '.webp'), area + ' at ' + width + ' px');
				return name;
			});
		const names = labels(desktop ?? '', 1440);
		assert.ok(names.length, area);
		assert.deepEqual(labels(phone ?? '', 390), names, area);
	}
	const paths = new Set(Array.from(inventory.matchAll(/\]\((review\/\d+\/[\w-]+\.webp)\)/gu), (match) => match[1]!));
	for (const path of paths) {
		const file = readFileSync(join(docs, path));
		assert.equal(file.toString('ascii', 0, 4), 'RIFF', path);
		assert.equal(file.toString('ascii', 8, 12), 'WEBP', path);
		assert.equal(file.readUInt32LE(4) + 8, file.length, path + ' RIFF length');
	}
});
