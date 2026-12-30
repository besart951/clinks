import type { RoleId } from '@clinks/domain/ids';
import type { Role } from '@clinks/domain/tenancy';
import type { RoleInput, RoleOperations } from '../../data/account.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { FormSubmission, type FormFeedback } from '../../state/form-submission.svelte.ts';
import { withLevel, type RightArea, type GroupLevel, type RightLevel } from './role-rights.ts';

export type RoleEditing = FormFeedback & {
	readonly account: RoleOperations;
	readonly session: ScopedSource['session'] & { refresh(): Promise<unknown> };
};

function copyInput(role: RoleInput): RoleInput {
	return { id: role.id, name: role.name, permissions: [...role.permissions] };
}

function sameRights(a: RoleInput, b: RoleInput) {
	return a.permissions.length === b.permissions.length && a.permissions.every((p) => b.permissions.includes(p));
}

/** The selected role and draft move together. Returned ids belong only to the draft that was sent. */
export class RoleEditor {
	readonly #saving: FormSubmission;
	#saved = $state.raw<RoleInput | null>(null);
	editing = $state<RoleInput | null>(null);
	selectedId = $state<RoleId | null>(null);
	tab = $state<'rights' | 'members'>('rights');

	constructor(private readonly source: RoleEditing) {
		this.#saving = new FormSubmission(source);
	}
	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	editable(role: Pick<Role, 'kind'>) {
		return role.kind === 'custom';
	}

	select(role: Role) {
		this.selectedId = role.id;
		this.edit(role);
	}

	edit(role: Role | null) {
		this.editing = role
			? this.editable(role)
				? copyInput(role)
				: null
			: { id: null, name: '', permissions: ['contacts.read', 'calendar.read'] };
		this.#saved = this.editing ? copyInput(this.editing) : null;
		this.#saving.clear();
	}

	duplicate(role: Role, copyName: string) {
		this.editing = { id: null, name: copyName, permissions: [...role.permissions] };
		this.#saved = null;
		this.tab = 'rights';
		this.#saving.clear();
	}

	get dirty() {
		return (
			!!this.editing &&
			(!this.#saved || this.editing.name !== this.#saved.name || !sameRights(this.editing, this.#saved))
		);
	}

	draftFor(role: Pick<Role, 'id' | 'kind'> | null) {
		if (role && !this.editable(role)) return null;
		return this.editing?.id === (role?.id ?? null) ? this.editing : null;
	}

	#draftOf(role: Role | null) {
		if (!this.editing && role && this.editable(role)) this.edit(role);
		return this.draftFor(role);
	}

	nameOf(role: Role | null) {
		return this.draftFor(role)?.name ?? role?.name ?? '';
	}

	rename(role: Role | null, name: string) {
		const draft = this.#draftOf(role);
		if (!draft) return;
		draft.name = name;
		delete this.#saving.fields.name;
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

	async save(): Promise<boolean> {
		const draft = this.editing;
		if (!draft) return false;
		const scope = sessionScope(this.source);
		const posted = copyInput(draft);
		const saved = await this.#saving.attempt(
			() => this.source.account.saveRole(posted),
			'ui.ws.roles.saved',
			(outcome) =>
				scope.active() &&
				draft === this.editing &&
				(outcome === 'success' || (draft.name === posted.name && sameRights(draft, posted))),
		);
		if (!saved || !scope.active() || draft !== this.editing) return false;
		// Merge the canonical fields only where the user has not continued editing.
		draft.id = saved.id;
		if (draft.name === posted.name) draft.name = saved.name;
		if (sameRights(draft, posted)) draft.permissions = [...saved.permissions];
		this.selectedId = saved.id;
		this.#saved = copyInput(saved);
		await this.source.session.refresh();
		return true;
	}

	async reset(role: Role) {
		if (!role.template || !this.editable(role)) return;
		const scope = sessionScope(this.source, role.tenantId);
		const draft = this.editing;
		const selected = this.selectedId;
		const current = () => scope.active() && this.editing === draft && this.selectedId === selected;
		const before = draft ? copyInput(draft) : null;
		const saved = await this.#saving.attempt(
			() => this.source.account.resetRole(role.id),
			'ui.ws.roles.reset_done',
			current,
		);
		if (!saved || !current()) return;
		if (!draft || !before || (draft.name === before.name && sameRights(draft, before))) this.select(saved);
		else this.#saved = copyInput(saved);
		await this.source.session.refresh();
	}

	async remove(role: Role) {
		if (!this.editable(role)) return;
		const scope = sessionScope(this.source, role.tenantId);
		const draft = this.editing;
		const selected = this.selectedId;
		const current = () => scope.active() && this.editing === draft && this.selectedId === selected;
		const done = await this.#saving.attempt(
			() => this.source.account.deleteRole(role.id),
			'ui.ws.roles.deleted',
			current,
		);
		if (done !== null && current()) {
			this.selectedId = null;
			this.editing = null;
			this.#saved = null;
		}
	}
}
