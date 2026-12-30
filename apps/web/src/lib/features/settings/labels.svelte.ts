import type { ContactLabel, LabelGroup } from '@clinks/domain/contact-labels';
import { labelColors, labelSuggestionsFor } from '@clinks/domain/contact-labels';
import type { LabelGroupId, LabelId } from '@clinks/domain/ids';
import type { PartyRole } from '@clinks/domain/party-roles';
import type { PartyReader } from '../../data/parties/directory.ts';
import type { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type LabelCatalog } from '../contacts/contact-labels.ts';
import { visibleRoles } from '../contacts/contact-roles.ts';
import { labelCatalog } from '../contacts/label-catalog.ts';

type LabelsContext = Pick<PartyReader, 'session'> &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly api: { [K in 'labelGroups' | 'labels']: Pick<Workspace['api'][K], 'list' | 'create' | 'update'> };
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};

/** The label catalog in Settings › Merkmale: groups and their options, added, renamed, coloured, ordered, archived. */
export class LabelSettingsModel {
	readonly catalog: Resource<LabelCatalog>;
	showArchived = $state(false);
	#workspace: LabelsContext;

	constructor(workspace: LabelsContext) {
		this.#workspace = workspace;
		this.catalog = labelCatalog(workspace);
	}

	connect() {
		return this.catalog.connect();
	}

	/** The roles a group can be bound to: those the caller sees. */
	get roleOptions(): PartyRole[] {
		return visibleRoles(this.#workspace);
	}

	get groups() {
		const groups = this.catalog.data?.groups ?? [];
		return this.showArchived ? groups : groups.filter((group) => !group.archived);
	}

	/** The suggestions for the workspace's industry and modules that the caller may see, offered while empty. */
	get suggestions() {
		const tenant = this.#workspace.session.tenant;
		if (!tenant) return [];
		const visible = new Set(visibleRoles(this.#workspace));
		return labelSuggestionsFor(tenant.industry, tenant.enabledModules).filter(
			(suggestion) => suggestion.role === null || visible.has(suggestion.role),
		);
	}

	async takeSuggestions() {
		const { api } = this.#workspace;
		const start = this.catalog.data?.groups.length ?? 0;
		await this.#workspace.run(
			async () => {
				for (const [index, suggestion] of this.suggestions.entries()) {
					const group = await api.labelGroups.create({
						name: suggestion.name,
						multiple: suggestion.multiple,
						role: suggestion.role,
						position: start + index,
						archived: false,
					});
					for (const [position, option] of suggestion.options.entries())
						await api.labels.create({
							groupId: group.id,
							name: option.name,
							color: option.color,
							role: group.role,
							position,
							archived: false,
						});
				}
			},
			{ success: 'ui.ws.labels.suggestions_taken' },
		);
	}

	addGroup(name: string, multiple: boolean, role: PartyRole | null) {
		const position = this.catalog.data?.groups.length ?? 0;
		return this.#workspace.run(
			() => this.#workspace.api.labelGroups.create({ name: name.trim(), multiple, role, position, archived: false }),
			{ success: 'ui.ws.labels.group_added' },
		);
	}

	updateGroup(group: LabelGroup, patch: Partial<Pick<LabelGroup, 'name' | 'multiple' | 'archived'>>) {
		return this.#workspace.run(() => this.#workspace.api.labelGroups.update(group.id, group.revision, patch));
	}

	addOption(group: LabelGroup & { options: ContactLabel[] }, name: string) {
		// A new option takes the next colour so neighbours stay apart.
		const color = labelColors[group.options.length % labelColors.length];
		return this.#workspace.run(() =>
			this.#workspace.api.labels.create({
				groupId: group.id,
				name: name.trim(),
				color,
				// Set by the server from the group; sent so the draft is whole.
				role: group.role,
				position: group.options.length,
				archived: false,
			}),
		);
	}

	updateOption(option: ContactLabel, patch: Partial<Pick<ContactLabel, 'name' | 'color' | 'archived'>>) {
		return this.#workspace.run(() => this.#workspace.api.labels.update(option.id, option.revision, patch));
	}

	/** Moves a group or an option one place up or down by renumbering its list. */
	move<Row extends { id: LabelGroupId | LabelId; revision: number; position: number }>(
		rows: readonly Row[],
		row: Row,
		step: -1 | 1,
	) {
		return this.moveTo(rows, row, rows.indexOf(row) + step);
	}

	/** Puts a group or an option at `target` (dragged there) and renumbers the rows that moved. */
	async moveTo<Row extends { id: LabelGroupId | LabelId; revision: number; position: number }>(
		rows: readonly Row[],
		row: Row,
		target: number,
	) {
		const index = rows.indexOf(row);
		if (index < 0 || target < 0 || target >= rows.length || target === index) return;
		const order = rows.filter((other) => other !== row);
		order.splice(target, 0, row);
		const { api } = this.#workspace;
		await this.#workspace.run(async () => {
			for (const [position, item] of order.entries()) {
				if (item.position === position) continue;
				if ('groupId' in item) await api.labels.update(item.id as LabelId, item.revision, { position });
				else await api.labelGroups.update(item.id as LabelGroupId, item.revision, { position });
			}
		});
	}
}
