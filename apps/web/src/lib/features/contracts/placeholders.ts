import { contractPlaceholders } from '@clinks/domain/contracts';
import type { ContractText } from './translate';

type Placeholder = (typeof contractPlaceholders)[number];
type Source = Placeholder extends `${infer Prefix}.${string}` ? Prefix : never;

/** Which menu group a placeholder's source goes in; a new source does not compile until it has one. */
const sourceGroup = {
	practice: 'ui.ws.contract.ph_group_practice',
	party: 'ui.ws.contract.ph_group_party',
	issuer: 'ui.ws.contract.ph_group_contract',
	issue: 'ui.ws.contract.ph_group_contract',
	care: 'ui.ws.contract.ph_group_terms',
	employee: 'ui.ws.contract.ph_group_terms',
	booking: 'ui.ws.contract.ph_group_terms',
	physio: 'ui.ws.contract.ph_group_terms',
	pricing: 'ui.ws.contract.ph_group_terms',
	terms: 'ui.ws.contract.ph_group_terms',
} as const satisfies Record<Source, string>;

/** The placeholder menu: practice, person, contract — in the order of `contractPlaceholders`. */
export const placeholderGroups = [...new Set(Object.values(sourceGroup))].map((label) => ({
	label,
	keys: contractPlaceholders.filter((key) => sourceGroup[key.split('.')[0] as Source] === label),
}));

/** «Vorname» for `party.firstName`. */
export function placeholderLabel(translate: ContractText, key: string): string {
	return translate(`ui.ws.contract.ph_${key.replace('.', '_').toLowerCase()}`);
}
