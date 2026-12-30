import { type WorkBlock, type WorkBlockKind } from '@clinks/domain/work-time';
import type { Repository } from '@clinks/contracts/repository';
import { type TimeState } from './time-data.ts';

/** Capture one instant for both ends of a switch. A delayed write cannot start another person's clock. */
export class ClockActions {
	constructor(
		private readonly state: Pick<TimeState, 'running' | 'me' | 'tenantId' | 'today' | 'blocksOf' | 'nowIso'>,
		private readonly store: Pick<Repository<WorkBlock>, 'create' | 'update'>,
	) {}
	async #switch(kind: WorkBlockKind | null) {
		const { me, tenantId, today, running, nowIso } = this.state;
		if (!me || !tenantId || kind === running?.kind) return;
		const note = kind === 'work' ? (this.state.blocksOf(today).findLast((b) => b.kind === 'work')?.note ?? '') : '';
		if (running) await this.store.update(running.id, running.revision, { endsAt: nowIso });
		if (!kind || me !== this.state.me || tenantId !== this.state.tenantId) return;
		await this.store.create({ userId: me, date: today, startsAt: nowIso, endsAt: null, kind, note });
	}
	async clockIn() {
		if (!this.state.running) await this.#switch('work');
	}
	startBreak() {
		return this.#switch('break');
	}
	resume() {
		return this.#switch('work');
	}
	clockOut() {
		return this.#switch(null);
	}
}
