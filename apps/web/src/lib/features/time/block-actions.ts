import { addDays, atTime } from '@clinks/domain/dates';
import type { CalendarDate } from '@clinks/domain/records';
import { dayTotals, requiredBreakMinutes, type WorkBlock, type WorkBlockKind } from '@clinks/domain/work-time';
import type { Repository } from '@clinks/contracts/repository';
import { type TimeState } from './time-data.ts';

export class BlockActions {
	constructor(
		private readonly state: Pick<TimeState, 'me' | 'selected' | 'blocksOf' | 'nowIso'>,
		private readonly store: Pick<Repository<WorkBlock>, 'create' | 'update' | 'remove'>,
	) {}
	async addBlock(input: { from: string; to: string; kind: WorkBlockKind; note: string }) {
		const me = this.state.me;
		if (!me) return;
		await this.store.create({
			userId: me,
			date: this.state.selected,
			startsAt: atTime(this.state.selected, input.from),
			endsAt: atTime(input.to < input.from ? addDays(this.state.selected, 1) : this.state.selected, input.to),
			kind: input.kind,
			note: input.note.trim(),
		});
	}

	async updateBlock(block: WorkBlock, input: { from: string; to: string | null; kind: WorkBlockKind; note: string }) {
		const to = input.to;
		await this.store.update(block.id, block.revision, {
			startsAt: atTime(block.date, input.from),
			endsAt: to === null ? null : atTime(to < input.from ? addDays(block.date, 1) : block.date, to),
			kind: input.kind,
			note: input.note.trim(),
		});
	}

	removeBlock(block: WorkBlock) {
		return this.store.remove(block.id);
	}

	/** Lengthens the day's first break so it meets the legal minimum. */
	async completeBreak(date: CalendarDate) {
		const blocks = this.state.blocksOf(date);
		const { work, breaks } = dayTotals(blocks, this.state.nowIso);
		const missing = requiredBreakMinutes(work) - breaks;
		const pause = blocks.find((b) => b.kind === 'break' && b.endsAt);
		if (missing <= 0 || !pause?.endsAt) return;
		const end = new Date(Date.parse(pause.endsAt) + missing * 60_000).toISOString();
		await this.store.update(pause.id, pause.revision, { endsAt: end });
		const next = blocks.find((b) => b.startsAt === pause.endsAt && b.kind === 'work');
		if (next) await this.store.update(next.id, next.revision, { startsAt: end });
	}
}
