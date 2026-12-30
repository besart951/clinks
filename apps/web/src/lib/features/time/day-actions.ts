import { newId } from '@clinks/domain/ids';
import { type WorkDay, type WorkDayKind, type WorkExtra } from '@clinks/domain/work-time';
import type { Repository } from '@clinks/contracts/repository';
import { type TimeState } from './time-data.ts';

export class DayActions {
	constructor(
		private readonly state: Pick<TimeState, 'me' | 'selected' | 'dayOf'>,
		private readonly store: Pick<Repository<WorkDay>, 'create' | 'update'>,
	) {}
	async #saveDay(patch: Partial<Pick<WorkDay, 'kind' | 'half' | 'note' | 'extras'>>) {
		const me = this.state.me;
		if (!me) return;
		const day = this.state.dayOf(this.state.selected);
		if (day) await this.store.update(day.id, day.revision, patch);
		else
			await this.store.create({
				userId: me,
				date: this.state.selected,
				kind: 'work',
				half: false,
				note: '',
				extras: [],
				...patch,
			});
	}

	setKind(kind: WorkDayKind) {
		return this.#saveDay({
			kind,
			half: kind === 'work' || kind === 'off' ? false : (this.state.dayOf(this.state.selected)?.half ?? false),
		});
	}

	setHalf(half: boolean) {
		return this.#saveDay({ half });
	}

	setNote(note: string) {
		return this.#saveDay({ note: note.trim() });
	}

	addExtra(extra: Omit<WorkExtra, 'id'>) {
		const extras = this.state.dayOf(this.state.selected)?.extras ?? [];
		return this.#saveDay({ extras: [...extras, { ...extra, id: newId() }] });
	}

	removeExtra(id: string) {
		return this.#saveDay({ extras: (this.state.dayOf(this.state.selected)?.extras ?? []).filter((e) => e.id !== id) });
	}
}
