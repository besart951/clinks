import type { RoleId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import type { Role } from '@clinks/domain/tenancy';
import {
	dormantProducts,
	productBooked,
	products,
	rightGroups,
	roleAvailable,
	templateFor,
	type ProductKey,
} from '@clinks/domain/products';
import { roleGrants } from '@clinks/domain/permissions';
import type { Member } from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { SettingsSubmission } from './settings.svelte.ts';

/** One line of the rights: an area with a read and/or a write right. */
export interface RightArea {
	area: string;
	read: Permission | null;
	write: Permission | null;
}

/** How far a role reaches in an area. A right of its own (no read/write pair) is only `none` or `write`. */
export type RightLevel = 'none' | 'read' | 'write';

/** What a section's quick buttons set: nothing, everything to see, everything. */
export type GroupLevel = 'none' | 'read' | 'full';

/** The kinds of role in the list, in its order. */
export const roleSections = ['system', 'template', 'custom'] as const;
export type RoleSection = (typeof roleSections)[number];

export type RolesView = 'detail' | 'matrix';
export type RoleTab = 'rights' | 'members';

/** The level a set of permissions gives in an area. */
export function levelIn(permissions: readonly Permission[], area: RightArea): RightLevel {
	if (area.write && permissions.includes(area.write)) return 'write';
	if (area.read && permissions.includes(area.read)) return 'read';
	return 'none';
}

/** The permissions after setting an area to a level; editing includes seeing. */
export function withLevel(permissions: readonly Permission[], area: RightArea, level: RightLevel): Permission[] {
	const rest = permissions.filter((permission) => permission !== area.read && permission !== area.write);
	if (level === 'none') return rest;
	if (level === 'read') return area.read ? [...rest, area.read] : rest;
	return [...rest, ...([area.read, area.write].filter(Boolean) as Permission[])];
}

/** Whether an area is a single right that is on or off (e.g. «Woche freigeben»), not a see/edit pair. */
export function isSwitch(area: RightArea): boolean {
	return !area.read || !area.write;
}

/** Settings › Rollen: the roles in a list, one role's rights in detail or all roles side by side. */
export class RolesModel {
	#workspace: Workspace;
	#saving: SettingsSubmission;
	readonly resource: Resource<{ roles: Role[]; members: Member[] }>;
	/** The role being changed: a copy of a custom role's rights, or a new role (`id: null`). */
	editing = $state<{ id: RoleId | null; name: string; permissions: Permission[] } | null>(null);
	view = $state<RolesView>('detail');
	tab = $state<RoleTab>('rights');
	selectedId = $state<RoleId | null>(null);
	roleSearch = $state('');
	rightSearch = $state('');
	onlyActive = $state(false);
	/** The product section on show; `null` for all. */
	group = $state<ProductKey | null>(null);
	#saved = $state('');

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#saving = new SettingsSubmission(workspace);
		this.resource = new Resource(workspace.db, ['roles', 'memberships'], async () => {
			const data = await workspace.account.members();
			return { roles: data.roles, members: data.members };
		});
	}

	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	set fields(fields: { [field: string]: string }) {
		this.#saving.fields = fields;
	}

	#tenant() {
		return this.#workspace.session.tenant ?? { plan: 'starter' as const, enabledModules: [] };
	}

	/** Roles that can be given in this workspace: templates of unbooked products stay hidden. */
	available(roles: Role[]): Role[] {
		return roles.filter((role) => roleAvailable(role, this.#tenant()));
	}

	/** Where a role is listed: the two protected ones, those made from a product template, the workspace's own. */
	section(role: Pick<Role, 'kind' | 'template'>): RoleSection {
		return role.kind !== 'custom' ? 'system' : role.template ? 'template' : 'custom';
	}

	/** The available roles matching the search, by section. */
	listed(roles: Role[]): { section: RoleSection; roles: Role[] }[] {
		const query = this.roleSearch.trim().toLocaleLowerCase();
		const matching = this.available(roles).filter((role) => !query || role.name.toLocaleLowerCase().includes(query));
		return roleSections.map((section) => ({
			section,
			roles: matching.filter((role) => this.section(role) === section),
		}));
	}

	/** The role on show: the selected one, else the first available. */
	selected(roles: Role[]): Role | null {
		const available = this.available(roles);
		return available.find((role) => role.id === this.selectedId) ?? available[0] ?? null;
	}

	/** The sections of the rights: the basics, each booked product, administration. */
	get groups() {
		return rightGroups().filter((group) => group.areas.length > 0 && productBooked(this.#tenant(), group.product));
	}

	/** Products not booked here; their sections are left out. */
	get hiddenProducts(): ProductKey[] {
		return products
			.filter((product) => product.availability !== 'always' && !productBooked(this.#tenant(), product.key))
			.map((product) => product.key);
	}

	/** Products whose rights the role holds although they are not booked. */
	dormant(role: Pick<Role, 'permissions'>): ProductKey[] {
		return dormantProducts(role.permissions, this.#tenant());
	}

	/** The product a template role comes with. */
	templateProduct(role: Pick<Role, 'template'>): ProductKey | null {
		return templateFor(role.template)?.product ?? null;
	}

	/** Booked products the role holds any right of, for the chips in the list. */
	productsOf(role: Pick<Role, 'permissions' | 'kind'>): ProductKey[] {
		return this.groups
			.filter((group) => group.product !== 'core' && group.product !== 'admin')
			.filter((group) =>
				group.areas.some((area) => [area.read, area.write].some((right) => right && roleGrants(role, right))),
			)
			.map((group) => group.product);
	}

	usage(roleId: RoleId) {
		return this.members(roleId).length;
	}

	/** Active members with a role. */
	members(roleId: RoleId): Member[] {
		return (this.resource.data?.members ?? []).filter(
			(member) => member.role.id === roleId && member.membership.status === 'active',
		);
	}

	/** Whether the role's rights can be changed here: protected roles only show theirs. */
	editable(role: Pick<Role, 'kind'>): boolean {
		return role.kind === 'custom';
	}

	/** Shows a role: its rights become editable when it is a custom role. */
	select(role: Role) {
		this.selectedId = role.id;
		if (this.editable(role)) this.edit(role);
		else this.editing = null;
	}

	/** The draft of `role`, started on the first change. */
	#draftOf(role: Role | null) {
		if (!this.editing && role && this.editable(role)) this.edit(role);
		return this.editing;
	}

	/** The name on show: the draft's while editing. */
	nameOf(role: Role | null): string {
		return this.editing && (this.editing.id === null || this.editing.id === role?.id)
			? this.editing.name
			: (role?.name ?? '');
	}

	rename(role: Role | null, name: string) {
		const draft = this.#draftOf(role);
		if (draft) draft.name = name;
	}

	edit(role: Role | null) {
		this.editing = role
			? { id: role.id, name: role.name, permissions: [...role.permissions] }
			: { id: null, name: '', permissions: ['contacts.read', 'calendar.read'] };
		this.#saved = JSON.stringify(this.editing);
		this.#saving.fields = {};
	}

	/** A new role with the rights of `role`, to save under a name of its own. */
	duplicate(role: Role, copyName: string) {
		this.editing = { id: null, name: copyName, permissions: [...role.permissions] };
		this.#saved = '';
		this.tab = 'rights';
		this.#saving.fields = {};
	}

	get dirty(): boolean {
		return this.editing !== null && JSON.stringify(this.editing) !== this.#saved;
	}

	/** The permissions on show: the draft while editing, else the role's own. */
	permissionsOf(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null): Permission[] {
		if (this.editing && (this.editing.id === null || this.editing.id === role?.id)) return this.editing.permissions;
		if (!role) return [];
		return role.kind === 'administrator' ? this.groups.flatMap((group) => rightsOf(group.areas)) : role.permissions;
	}

	level(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null, area: RightArea): RightLevel {
		return levelIn(this.permissionsOf(role), area);
	}

	setLevel(role: Role | null, area: RightArea, level: RightLevel) {
		const draft = this.#draftOf(role);
		if (draft) draft.permissions = withLevel(draft.permissions, area, level);
	}

	/** Sets every area of a section: nothing, all to see (single rights off), or everything. */
	setGroup(role: Role | null, areas: readonly RightArea[], level: GroupLevel) {
		for (const area of areas)
			this.setLevel(role, area, level === 'full' ? 'write' : level === 'read' && area.read ? 'read' : 'none');
	}

	/** «2 / 3 aktiv»: areas with any right, of all areas in the section. */
	active(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null, areas: readonly RightArea[]): number {
		return areas.filter((area) => this.level(role, area) !== 'none').length;
	}

	/** The sections and areas on show after the section filter, the search and «Nur aktive Rechte». */
	shownGroups(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null, label: (area: RightArea) => string) {
		const query = this.rightSearch.trim().toLocaleLowerCase();
		return this.groups
			.filter((group) => this.group === null || group.product === this.group)
			.map((group) => ({
				...group,
				areas: group.areas.filter(
					(area) =>
						(!query || label(area).toLocaleLowerCase().includes(query)) &&
						(!this.onlyActive || this.level(role, area) !== 'none'),
				),
			}))
			.filter((group) => group.areas.length > 0);
	}

	toggle(permission: Permission) {
		if (!this.editing) return;
		const has = this.editing.permissions.includes(permission);
		this.editing.permissions = has
			? this.editing.permissions.filter((candidate) => candidate !== permission)
			: [...this.editing.permissions, permission];
		if (!has && permission.endsWith('.write')) {
			const read = permission.replace('.write', '.read') as Permission;
			if (!this.editing.permissions.includes(read)) this.editing.permissions = [...this.editing.permissions, read];
		}
	}

	discard(roles: Role[]) {
		const role = this.selected(roles);
		if (role && this.editable(role)) this.edit(role);
		else this.editing = null;
	}

	async save(): Promise<boolean> {
		if (!this.editing) return false;
		const saved = await this.#saving.attempt(
			() => this.#workspace.account.saveRole($state.snapshot(this.editing!)),
			'ui.ws.roles.saved',
		);
		if (saved) {
			this.selectedId = saved.id;
			this.edit(saved);
			await this.#workspace.session.refresh();
		}
		return saved !== null;
	}

	async reset(role: Role) {
		const saved = await this.#saving.attempt(
			() => this.#workspace.account.resetRole(role.id),
			'ui.ws.roles.reset_done',
		);
		if (saved) {
			this.edit(saved);
			await this.#workspace.session.refresh();
		}
	}

	async remove(role: Role) {
		const done = await this.#workspace.run(() => this.#workspace.account.deleteRole(role.id), {
			success: 'ui.ws.roles.deleted',
		});
		if (done !== null) {
			this.selectedId = null;
			this.editing = null;
		}
	}
}

function rightsOf(areas: readonly RightArea[]): Permission[] {
	return areas.flatMap((area) => [area.read, area.write].filter(Boolean) as Permission[]);
}
