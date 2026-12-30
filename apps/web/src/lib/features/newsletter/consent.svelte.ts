import type { ConsentView } from '@clinks/contracts/newsletter';
import type { PartyId } from '@clinks/domain/ids';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type ConsentContext = Pick<Workspace, 'changes' | 'fieldErrors' | 'message'> & {
	readonly newsletterConsents: Pick<Workspace['newsletterConsents'], 'history' | 'record'>;
};

/** A contact's newsletter consent: the history as proof, and recording or withdrawing it by hand. */
export class ConsentModel {
	readonly history: Resource<ConsentView[]>;
	/** «Einwilligung erfassen» or «Abmelden»: the note says how it was given or withdrawn. */
	draft = $state<{ status: 'subscribed' | 'unsubscribed'; email: string; note: string } | null>(null);
	errors = $state<Record<string, string>>({});
	busy = $state(false);
	readonly #workspace: ConsentContext;
	/** Read when needed: the page may switch to another contact with the same card. */
	readonly #partyId: () => PartyId;

	constructor(workspace: ConsentContext, partyId: () => PartyId) {
		this.#workspace = workspace;
		this.#partyId = partyId;
		this.history = new Resource(workspace.changes, ['newsletterConsents', 'parties'], () =>
			workspace.newsletterConsents.history(partyId()),
		);
	}

	start(status: 'subscribed' | 'unsubscribed', email: string) {
		this.errors = {};
		this.draft = { status, email, note: '' };
	}

	async save() {
		const draft = this.draft;
		if (!draft) return;
		this.busy = true;
		this.errors = {};
		try {
			await this.#workspace.newsletterConsents.record(this.#partyId(), $state.snapshot(draft));
			this.draft = null;
			await this.history.reload(true);
		} catch (error) {
			this.errors = this.#workspace.fieldErrors(error);
			if (Object.keys(this.errors).length === 0) this.errors = { note: this.#workspace.message(error) };
		} finally {
			this.busy = false;
		}
	}
}
