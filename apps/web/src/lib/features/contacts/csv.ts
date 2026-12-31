import { splitStreet } from '@clinks/domain/address';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import { uniteLabels } from '@clinks/domain/contact-labels';
import type { LabelId } from '@clinks/domain/ids';
import type { PartyView } from '../../data/parties/directory.ts';
import { emptyPartyForm, type PartyFormValue } from '../../data/parties/form.ts';

/** A row of the file: the contact, and for a person the organisation they work for. */
export type ImportedContact = PartyFormValue & {
	employer: string;
	referrer?: { glnNumber: string; zsrNumber: string; institution: string; specialty: string };
};

/** Splits CSV text with comma or semicolon separators and quoted fields. */
export function parseCsv(text: string): string[][] {
	const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
	const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let index = 0; index < text.length; index++) {
		const character = text[index];
		if (quoted) {
			if (character === '"' && text[index + 1] === '"') {
				field += '"';
				index++;
			} else if (character === '"') quoted = false;
			else field += character;
		} else if (character === '"') quoted = true;
		else if (character === separator) {
			row.push(field.trim());
			field = '';
		} else if (character === '\n' || character === '\r') {
			if (character === '\r' && text[index + 1] === '\n') index++;
			row.push(field.trim());
			if (row.some((value) => value !== '')) rows.push(row);
			row = [];
			field = '';
		} else field += character;
	}
	row.push(field.trim());
	if (row.some((value) => value !== '')) rows.push(row);
	return rows;
}

const columnAliases: { [field: string]: string[] } = {
	firstName: ['vorname', 'first name', 'firstname', 'prénom'],
	lastName: ['nachname', 'name', 'last name', 'lastname', 'nom'],
	organization: ['firma', 'company', 'unternehmen', 'organisation'],
	email: ['e-mail', 'email', 'mail'],
	phone: ['telefon', 'phone', 'tel'],
	mobile: ['mobile', 'handy', 'natel', 'mobil'],
	street: ['strasse', 'adresse', 'street', 'address'],
	houseNumber: ['hausnummer', 'hausnr', 'nr', 'nr.', 'house number', 'number', 'numéro'],
	zip: ['plz', 'zip', 'postleitzahl'],
	city: ['ort', 'city', 'stadt', 'wohnort'],
	gln: ['gln', 'gln-number', 'gln-nummer'],
	zsr: ['zsr', 'zsr-number', 'zsr-nummer'],
	institution: ['institution', 'praxis'],
	specialty: ['fachrichtung', 'specialty'],
	labels: ['merkmale', 'etiketten', 'tags', 'schlagwörter', 'labels', 'étiquettes'],
};

/**
 * Maps header names in German, English or French to contact fields. A row with a family name is a person, and its
 * «Firma» the organisation they work for; a row with only a «Firma» is that organisation. A «Merkmale» column lists
 * label names separated by commas; `labelNamed` finds them in the catalog, and names it does not know are returned
 * in `unknown`.
 */
export function contactsFromCsv(
	rows: string[][],
	labelNamed: (name: string) => LabelId | undefined = () => undefined,
	groupOf: (id: LabelId) => Pick<LabelGroup, 'id' | 'multiple'> | undefined = () => undefined,
): { drafts: ImportedContact[]; unknown: string[] } {
	const [header, ...data] = rows;
	if (!header) return { drafts: [], unknown: [] };
	const unknown = new Set<string>();
	const labels = (text: string) =>
		text
			.split(/[,|]/)
			.map((name) => name.trim())
			.filter(Boolean)
			.flatMap((name) => {
				const id = labelNamed(name);
				if (!id) unknown.add(name);
				return id ? [id] : [];
			});
	const index = (field: string) => header.findIndex((name) => columnAliases[field].includes(name.trim().toLowerCase()));
	const columns = Object.fromEntries(Object.keys(columnAliases).map((field) => [field, index(field)]));
	const value = (row: string[], field: string) => (columns[field] >= 0 ? (row[columns[field]] ?? '') : '');
	const drafts = data.map((row): ImportedContact => {
		const company = value(row, 'organization');
		const lastName = value(row, 'lastName');
		const organization = company !== '' && !lastName;
		return {
			...emptyPartyForm(organization ? 'organization' : 'person'),
			firstName: organization ? '' : value(row, 'firstName'),
			lastName,
			organizationName: organization ? company : '',
			employer: organization ? '' : company,
			...(['gln', 'zsr', 'institution', 'specialty'].some((field) => columns[field] >= 0)
				? {
						referrer: {
							glnNumber: value(row, 'gln'),
							zsrNumber: value(row, 'zsr'),
							institution: value(row, 'institution'),
							specialty: value(row, 'specialty'),
						},
					}
				: {}),
			email: value(row, 'email'),
			phone: value(row, 'phone'),
			mobile: value(row, 'mobile'),
			address: {
				// One «Adresse» column with the number in it is split as well.
				...(value(row, 'houseNumber')
					? { street: value(row, 'street'), houseNumber: value(row, 'houseNumber') }
					: splitStreet(value(row, 'street'))),
				zip: value(row, 'zip'),
				city: value(row, 'city'),
			},
			labels: uniteLabels([labels(value(row, 'labels'))], groupOf),
		};
	});
	return { drafts, unknown: [...unknown] };
}

/** The name a row is listed under before it is imported. */
export function importedName(draft: ImportedContact): string {
	return draft.kind === 'organization' ? draft.organizationName : `${draft.firstName} ${draft.lastName}`.trim();
}

/** Parties with the same key are probably the same one: the same e-mail, or the same name in the same place. */
export function duplicateKey(view: PartyView): string {
	const { email, address } = view.contactable;
	if (email) return email.toLowerCase();
	return `${view.name} ${address?.city ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
}
