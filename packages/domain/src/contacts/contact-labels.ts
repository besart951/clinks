import { partyRoleAccess, type PartyRole } from './party-roles.ts';
import type { LabelGroupId, LabelId } from '../shared/ids.ts';
import type { Industry, ModuleKey } from '../access/modules.ts';
import type { TenantOwned } from '../shared/records.ts';

/** The colours an option can have; the web app maps each to its own classes. */
export const labelColors = ['gray', 'red', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'] as const;
export type LabelColor = (typeof labelColors)[number];

export function isLabelColor(value: unknown): value is LabelColor {
	return typeof value === 'string' && (labelColors as readonly string[]).includes(value);
}

/**
 * The labels of several lists together, e.g. of contacts being merged: every option once, and in a single-choice group
 * the first list's option wins. Options whose group is not known (hidden from the caller) are kept as they are.
 */
export function uniteLabels(
	lists: readonly (readonly LabelId[])[],
	groupOf: (id: LabelId) => Pick<LabelGroup, 'id' | 'multiple'> | undefined,
): LabelId[] {
	const result: LabelId[] = [];
	const taken = new Set<LabelGroupId>();
	for (const id of lists.flat()) {
		if (result.includes(id)) continue;
		const group = groupOf(id);
		if (group && !group.multiple) {
			if (taken.has(group.id)) continue;
			taken.add(group.id);
		}
		result.push(id);
	}
	return result;
}

/** Why a contact's labels are refused. */
export type LabelProblem = 'unknown' | 'archived' | 'single' | 'role';

export const labelErrors = {
	unknown: 'error.ws.label_unknown',
	archived: 'error.ws.label_archived',
	single: 'error.ws.label_single',
	role: 'error.ws.label_role',
} as const satisfies Record<LabelProblem, string>;

type LabelDetails = Pick<ContactLabel, 'id' | 'groupId' | 'archived'>;
type LabelCategory = Pick<LabelGroup, 'id' | 'multiple' | 'role' | 'archived'>;
export type LabelOption = Pick<ContactLabel, 'id' | 'archived'> & { group: LabelCategory };
export type LabelIndex = ReadonlyMap<string, LabelOption>;

export function indexLabels(known: readonly LabelDetails[], groups: readonly LabelCategory[]): LabelIndex {
	const categories = new Map(groups.map((group) => [group.id, group]));
	const options = new Map<LabelId, LabelOption>();
	for (const { id, groupId, archived } of known) {
		const group = categories.get(groupId);
		if (group) options.set(id, { id, archived, group });
	}
	return options;
}

/**
 * Checks the labels a contact gets. `known` are the options the caller sees (with their groups); ids the contact
 * already had stay even if the caller does not see them or they were archived since. New ids must be known and not
 * archived; a single-choice group keeps one option; a group bound to a role needs the contact to have that role.
 */
export function checkContactLabels(
	input: {
		next: readonly LabelId[];
		before: readonly LabelId[];
		roles: readonly PartyRole[];
	} & ({ options: LabelIndex } | { known: readonly LabelDetails[]; groups: readonly LabelCategory[] }),
): LabelProblem | null {
	const options = 'options' in input ? input.options : indexLabels(input.known, input.groups);
	const before = new Set(input.before);
	const next = new Set(input.next);
	// Reserve retained choices first, regardless of input order. Keep old hidden or archived assignments intact.
	const taken = new Set<LabelGroupId>();
	for (const id of next) {
		if (!before.has(id)) continue;
		const option = options.get(id);
		if (option) taken.add(option.group.id);
	}
	for (const id of next) {
		if (before.has(id)) continue;
		const option = options.get(id);
		if (!option) return 'unknown';
		const { group } = option;
		if (option.archived || group.archived) return 'archived';
		if (group.role && !input.roles.includes(group.role)) return 'role';
		if (!group.multiple && taken.has(group.id)) return 'single';
		taken.add(group.id);
	}
	return null;
}

/** Contacts match a filter when, in every group filtered, they have one of the chosen options. */
export function matchesLabels(
	labels: readonly LabelId[],
	filter: readonly LabelId[],
	groupOf: (id: LabelId) => LabelGroupId | undefined,
): boolean {
	if (filter.length === 0) return true;
	const wanted = new Map<LabelGroupId, LabelId[]>();
	for (const id of filter) {
		const group = groupOf(id);
		if (!group) return false;
		wanted.set(group, [...(wanted.get(group) ?? []), id]);
	}
	return [...wanted.values()].every((options) => options.some((id) => labels.includes(id)));
}

/** A suggested group for a new workspace; names are the business's own data, in its language. */
export interface LabelSuggestion {
	name: string;
	multiple: boolean;
	role: PartyRole | null;
	options: readonly { name: string; color: LabelColor }[];
}

const tags: LabelSuggestion = { name: 'Etiketten', multiple: true, role: null, options: [] };
const referral = (role: PartyRole): LabelSuggestion => ({
	name: 'Zuweisung durch',
	multiple: false,
	role,
	options: [
		{ name: 'Hausarzt', color: 'blue' },
		{ name: 'Spital', color: 'red' },
		{ name: 'Angehörige', color: 'amber' },
		{ name: 'Selbst', color: 'gray' },
	],
});

/** What a workspace starts with, per industry: slim, everything renameable and removable. */
export const labelSuggestions = {
	spitex: [
		{
			name: 'Region',
			multiple: false,
			role: null,
			options: [
				{ name: 'Biel', color: 'blue' },
				{ name: 'Lyss', color: 'green' },
				{ name: 'Aarberg', color: 'violet' },
			],
		},
		referral('client'),
		{
			name: 'KLV-Leistungsgruppen',
			multiple: true,
			role: 'client',
			options: [
				{ name: 'A Abklärung, Beratung, Koordination', color: 'teal' },
				{ name: 'B Untersuchung und Behandlung', color: 'blue' },
				{ name: 'C Grundpflege', color: 'violet' },
			],
		},
		tags,
	],
	physio: [
		referral('patient'),
		{
			name: 'Schwerpunkt',
			multiple: true,
			role: 'patient',
			options: [
				{ name: 'Orthopädie', color: 'blue' },
				{ name: 'Neurologie', color: 'violet' },
				{ name: 'Sport', color: 'green' },
			],
		},
		tags,
	],
	services: [tags],
} as const satisfies Record<Industry, readonly LabelSuggestion[]>;

/** The suggestions a workspace can take: groups bound to a role need that role's module. */
export function labelSuggestionsFor(industry: Industry, modules: readonly ModuleKey[]): readonly LabelSuggestion[] {
	return labelSuggestions[industry].filter((suggestion) => {
		const module = suggestion.role ? partyRoleAccess[suggestion.role].module : null;
		return module === null || modules.includes(module);
	});
}

/** A category of the workspace's contact labels, e.g. «Region»; `role` limits it to contacts of that role. */
export type LabelGroup = TenantOwned<LabelGroupId> & {
	name: string;
	/** Several options per contact, or one. */
	multiple: boolean;
	role: PartyRole | null;
	position: number;
	archived: boolean;
};

/** An option of a label group, e.g. «Biel». `role` repeats the group's, for the sync streams. */
export type ContactLabel = TenantOwned<LabelId> & {
	groupId: LabelGroupId;
	name: string;
	color: LabelColor;
	role: PartyRole | null;
	position: number;
	archived: boolean;
};
