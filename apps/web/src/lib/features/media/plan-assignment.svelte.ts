import { newId } from '@clinks/domain/ids';
import { addDays, daysBetween } from '@clinks/domain/dates';
import type { PlanDesk, PlanView, NewPlan } from '@clinks/contracts/media-assignments';
import { InlineAction, type ActionContext } from '../../state/inline-action.svelte.ts';
import { PlanCommand } from './plan-command.ts';

interface AssignmentContext extends ActionContext {
	save(input: NewPlan): Promise<void>;
	saved(): void;
}

export class PlanAssignment {
	readonly action: InlineAction;
	readonly #planId = newId<string>();
	readonly #command = new PlanCommand();
	starts = $state('');
	through = $state('');
	instruction = $state('');
	targets = $state.raw<PlanDesk['options']>([]);

	constructor(
		private readonly source: AssignmentContext,
		readonly desk: PlanDesk & { version?: string },
		readonly replaces: PlanView | null,
	) {
		this.action = new InlineAction(source);
		this.starts = desk.today;
		this.through = addDays(desk.today, desk.defaultDays - 1);
		this.instruction = replaces?.instruction ?? '';
		this.targets =
			replaces?.targets.filter((t) => desk.options.some((o) => o.id === t.id)) ??
			desk.options.filter((o) => o.id === desk.version);
	}

	get candidates() {
		const selected = new Set(this.targets.map((target) => target.id));
		return this.desk.options.filter((option) => !selected.has(option.id));
	}

	get valid() {
		if (!this.starts || !this.through || !this.targets.length) return false;
		const duration = daysBetween(this.starts, this.through) + 1;
		return duration >= this.desk.minDays && duration <= this.desk.maxDays;
	}

	add(id: string) {
		const option = this.candidates.find((o) => o.id === id);
		if (option && !this.action.busy) this.targets = [...this.targets, option];
	}

	remove(id: string) {
		if (!this.action.busy) this.targets = this.targets.filter((t) => t.id !== id);
	}

	shift(index: number, by: -1 | 1) {
		if (this.action.busy || !this.targets[index] || !this.targets[index + by]) return;
		const next = [...this.targets];
		[next[index], next[index + by]] = [next[index + by], next[index]];
		this.targets = next;
	}

	submit() {
		if (!this.valid) return;
		const draft = {
			planId: this.#planId,
			startsOn: this.starts,
			through: this.through,
			instruction: this.instruction,
			targets: this.targets.map(({ id, kind }) => ({ id, kind })),
			...(this.replaces ? { replaces: { planId: this.replaces.id, revision: this.replaces.revision } } : {}),
		};
		return this.action.run(
			() => this.source.save({ ...draft, operationId: this.#command.identify(draft) }),
			() => {
				// A reload failure does not invalidate the confirmed assignment. Only the read may be retried.
				this.action.dispose();
				this.source.saved();
			},
		);
	}
}
