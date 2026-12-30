import type { RoleId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import {
	dormantProducts,
	productBooked,
	products,
	rightGroups,
	roleAvailable,
	templateFor,
	type ProductKey,
} from '@clinks/domain/products';
import type { Role } from '@clinks/domain/tenancy';
import type { Member } from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { RoleEditor, type RoleEditing } from './role-editor.svelte.ts';
import { levelIn, rightsOf, type RightArea, type RightLevel } from './role-rights.ts';

type RolesContext = RoleEditing &
	Pick<Workspace, 'changes'> & {
		readonly account: Pick<Workspace['account'], 'members'>;
		readonly session: Pick<Workspace['session'], 'tenant'>;
	};
/** The kinds of role in the list, in its order. */
export const roleSections = ['system', 'template', 'custom'] as const;
export type RoleSection = (typeof roleSections)[number];

export type RolesView = 'detail' | 'matrix';
/** Settings › Rollen: the roles in a list, one role's rights in detail or all roles side by side. */
export class RolesModel {
	#workspace: RolesContext;

	readonly editor: RoleEditor;
	readonly resource: Resource<{ roles: Role[]; members: Member[] }>;
	view = $state<RolesView>('detail');
	roleSearch = $state('');
	rightSearch = $state('');
	onlyActive = $state(false);
	/** The product section on show; `null` for all. */
	group = $state<ProductKey | null>(null);
	constructor(workspace: RolesContext) {
		this.#workspace = workspace;
		this.editor = new RoleEditor(workspace);
		this.resource = new Resource(workspace.changes, ['roles', 'memberships'], async () => {
			const data = await workspace.account.members();
			return { roles: data.roles, members: data.members };
		});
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
		return available.find((role) => role.id === this.editor.selectedId) ?? available[0] ?? null;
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

	/** The permissions on show: the draft while editing, else the role's own. */
	permissionsOf(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null): Permission[] {
		const draft = this.editor.draftFor(role);
		if (draft) return draft.permissions;
		if (!role) return [];
		return role.kind === 'administrator' ? this.groups.flatMap((group) => rightsOf(group.areas)) : role.permissions;
	}

	level(role: Pick<Role, 'id' | 'permissions' | 'kind'> | null, area: RightArea): RightLevel {
		return levelIn(this.permissionsOf(role), area);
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

	discard(roles: Role[]) {
		const role = this.selected(roles);
		if (role) this.editor.select(role);
		else this.editor.edit(null);
	}
}
