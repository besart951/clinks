import type { ContactLabel, LabelColor, LabelGroup } from '@clinks/domain/contact-labels';
import type { LabelId } from '@clinks/domain/ids';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { ListQueries } from '../../data/workspace-api.ts';

type ContactLabelsContext = {
	readonly api: ListQueries<'labelGroups' | 'labels'>;
};

/** Classes of a label chip per colour; a new colour does not compile until it has its classes. */
export const labelColorClasses = {
	gray: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300',
	red: 'border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-200',
	amber: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200',
	green: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200',
	teal: 'border-teal-500/40 bg-teal-500/10 text-teal-800 dark:text-teal-200',
	blue: 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200',
	violet: 'border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-200',
	pink: 'border-pink-500/40 bg-pink-500/10 text-pink-800 dark:text-pink-200',
} as const satisfies Record<LabelColor, string>;

/** The spoken name of each colour, for the colour picker. */
export const labelColorNames = {
	gray: 'ui.ws.labels.color_gray',
	red: 'ui.ws.labels.color_red',
	amber: 'ui.ws.labels.color_amber',
	green: 'ui.ws.labels.color_green',
	teal: 'ui.ws.labels.color_teal',
	blue: 'ui.ws.labels.color_blue',
	violet: 'ui.ws.labels.color_violet',
	pink: 'ui.ws.labels.color_pink',
} as const satisfies Record<LabelColor, string>;

/** The swatch of each colour. */
export const labelSwatches = {
	gray: 'bg-zinc-400',
	red: 'bg-red-500',
	amber: 'bg-amber-500',
	green: 'bg-emerald-500',
	teal: 'bg-teal-500',
	blue: 'bg-sky-500',
	violet: 'bg-violet-500',
	pink: 'bg-pink-500',
} as const satisfies Record<LabelColor, string>;

/** The catalog as the caller sees it: groups with their options, in order. Archived ones are kept to name old labels. */
export interface LabelCatalog {
	groups: (LabelGroup & { options: ContactLabel[] })[];
	byId: Map<LabelId, ContactLabel>;
}

export async function loadLabelCatalog(workspace: ContactLabelsContext): Promise<LabelCatalog> {
	const [groups, labels] = await Promise.all([workspace.api.labelGroups.list(), workspace.api.labels.list()]);
	const byGroup = Map.groupBy(labels, (label) => label.groupId);
	const order = <T extends { position: number; name: string }>(left: T, right: T) =>
		left.position - right.position || left.name.localeCompare(right.name, 'de');
	return {
		groups: groups.toSorted(order).map((group) => ({
			...group,
			options: byGroup.get(group.id)?.toSorted(order) ?? [],
		})),
		byId: new Map(labels.map((label) => [label.id, label])),
	};
}

/** Whether there is anything to filter by: an active option in an active group. */
export function hasLabels(catalog: LabelCatalog): boolean {
	return catalog.groups.some((group) => !group.archived && group.options.some((option) => !option.archived));
}

/** Finds an option by name (any case) among the groups for all contacts, e.g. for a CSV column. */
export function labelNamed(catalog: LabelCatalog | null, name: string): LabelId | undefined {
	const wanted = name.trim().toLocaleLowerCase('de');
	return catalog?.groups
		.filter((group) => group.role === null && !group.archived)
		.flatMap((group) => group.options)
		.find((option) => !option.archived && option.name.toLocaleLowerCase('de') === wanted)?.id;
}

/** The groups a contact with these roles can take: not archived, and for a role the contact has. */
export function groupsFor(catalog: LabelCatalog, roles: readonly PartyRole[]) {
	return catalog.groups.filter((group) => !group.archived && (group.role === null || roles.includes(group.role)));
}

/** A contact's labels the caller can name, in catalog order. */
export function namedLabels(catalog: LabelCatalog, labels: readonly LabelId[]): ContactLabel[] {
	return catalog.groups.flatMap((group) => group.options.filter((option) => labels.includes(option.id)));
}

/** Sets a single-choice group to one option (or none), or flips an option of a multiple-choice group. */
export function chooseLabel(
	labels: readonly LabelId[],
	group: Pick<LabelGroup, 'multiple'> & { options: Pick<ContactLabel, 'id'>[] },
	option: LabelId | null,
): LabelId[] {
	if (group.multiple)
		return option === null
			? [...labels]
			: labels.includes(option)
				? labels.filter((id) => id !== option)
				: [...labels, option];
	const others = labels.filter((id) => !group.options.some((candidate) => candidate.id === id));
	return option === null ? others : [...others, option];
}
