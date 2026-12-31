import { normalizeZsr } from '@clinks/domain/formats';
import type { PartyView } from '../../data/parties/directory.ts';
import { rolesOf } from './contact-roles.ts';
import { importedName, type ImportedContact } from './csv.ts';

function keys(name: string, city: string, kind: string, gln: string, zsr: string): string[] {
	const normalize = (text: string) => text.toLocaleLowerCase('de').trim().replace(/\s+/gu, ' ');
	return [
		...(gln.trim() ? ['gln:' + gln.replace(/\s/gu, '')] : []),
		...(zsr.trim() ? ['zsr:' + normalizeZsr(zsr)] : []),
		'name:' + kind + ':' + normalize(name) + ':' + normalize(city),
	];
}

/** Skip records already present as referrers, including repeats within the import. */
export function uniqueReferrers(drafts: ImportedContact[], existing: PartyView[]): ImportedContact[] {
	const seen = new Set(
		existing
			.filter((view) => rolesOf(view).includes('referrer'))
			.flatMap((view) => {
				const facet = view.aggregate.facets.referrer;
				return keys(
					view.name,
					view.contactable.address?.city ?? '',
					view.party.kind,
					facet?.glnNumber ?? '',
					facet?.zsrNumber ?? '',
				);
			}),
	);
	return drafts.filter((draft) => {
		const identifiers = keys(
			importedName(draft),
			draft.address.city,
			draft.kind,
			draft.referrer?.glnNumber ?? '',
			draft.referrer?.zsrNumber ?? '',
		);
		if (identifiers.some((key) => seen.has(key))) return false;
		identifiers.forEach((key) => seen.add(key));
		return true;
	});
}
