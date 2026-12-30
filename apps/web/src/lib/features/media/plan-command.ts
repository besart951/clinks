import { newId } from '@clinks/domain/ids';

/** A lost response can be retried verbatim. A different plan or revision starts another command. */
export class PlanCommand {
	#pending?: { key: string; id: string };
	identify(input: object) {
		const key = JSON.stringify(input);
		if (this.#pending?.key !== key) this.#pending = { key, id: newId() };
		return this.#pending.id;
	}
	complete() {
		this.#pending = undefined;
	}
}
