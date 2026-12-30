import { onMount } from 'svelte';
import { Resource } from '../../state/resource.svelte.ts';
import type { Person } from '../../data/workspace-tables.ts';
import type { Workspace } from '../../workspace-context.ts';

type PeopleContext = Pick<Workspace, 'changes'> & {
	readonly api: Pick<Workspace['api'], 'people'>;
};

export type { Person };

/** Staff of the active tenant, including updates arriving after the screen opens. */
export class PeopleDirectory {
	readonly #resource: Resource<Person[]>;
	constructor(workspace: PeopleContext) {
		this.#resource = new Resource(workspace.changes, ['users', 'memberships'], () => workspace.api.people());
		onMount(() => this.#resource.connect());
	}
	get people(): Person[] {
		return this.#resource.data ?? [];
	}

	get(id: string | null | undefined): Person | undefined {
		return this.people.find((person) => person.id === id);
	}

	get byId(): Map<string, Person> {
		return new Map(this.people.map((person) => [person.id, person]));
	}
}
