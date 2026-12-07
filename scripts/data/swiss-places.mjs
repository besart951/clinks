// Builds the postal-code directory the address fields suggest places from, out of the official directory of
// localities (Amtliches Ortschaftenverzeichnis, swisstopo; Switzerland and Liechtenstein). Source, licence and how to
// update it: docs/ops/plz-verzeichnis.md.
//
//   node scripts/data/swiss-places.mjs <path to AMTOVZ_CSV_LV95.csv> <Stand, e.g. 1.12.2025>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [source, edition] = process.argv.slice(2);
if (!source || !edition) {
	console.error('Pfad zur Datei AMTOVZ_CSV_LV95.csv und den Stand des Verzeichnisses angeben (z. B. 1.12.2025).');
	process.exit(1);
}
const target = fileURLToPath(new URL('../../apps/web/src/lib/features/address/swiss-places.json', import.meta.url));

const [header, ...rows] = readFileSync(source, 'utf8')
	.replace(/^\uFEFF/u, '')
	.trim()
	.split(/\r?\n/);
const columns = header.split(';');
const at = (name) => {
	const index = columns.indexOf(name);
	if (index < 0) throw new Error(`Spalte ${name} fehlt in ${source}`);
	return index;
};
const [place, postcode] = [at('Ortschaftsname'), at('PLZ4')];

/** @type {Map<string, Set<string>>} */
const places = new Map();
for (const row of rows) {
	const cells = row.split(';');
	const zip = cells[postcode]?.trim();
	const name = cells[place]?.trim();
	if (!/^\d{4}$/.test(zip) || !name) continue;
	if (!places.has(zip)) places.set(zip, new Set());
	places.get(zip).add(name);
}

const directory = {
	// The terms of use ask for the source wherever the data is passed on; the file carries it.
	source: `Quelle: Bundesamt für Landestopografie swisstopo, Amtliches Ortschaftenverzeichnis mit Postleitzahl (Stand ${edition})`,
	places: Object.fromEntries(
		[...places.keys()].sort().map((zip) => [zip, [...places.get(zip)].sort((a, b) => a.localeCompare(b, 'de-CH'))]),
	),
};
writeFileSync(target, JSON.stringify(directory) + '\n');
console.log(`${Object.keys(directory.places).length} Postleitzahlen nach ${target}`);
