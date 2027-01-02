import { type WorkBlock, type WorkBlockKind } from '@clinks/domain/work-time';
import type { Repository } from '@clinks/contracts/repository';
import type { GeoPoint } from '../../platform/types.ts';
import { type TimeState } from './time-data.ts';

/** Capture one instant for both ends of a switch. A delayed write cannot start another person's clock. */
export class ClockActions {
	constructor(
		private readonly state: Pick<TimeState, 'running' | 'me' | 'tenantId' | 'today' | 'blocksOf' | 'nowIso'>,
		private readonly store: Pick<Repository<WorkBlock>, 'create' | 'update'>,
		private readonly captureLocation?: () => Promise<GeoPoint | null>,
	) {}
	async #switch(kind: WorkBlockKind | null) {
		const { me, tenantId, today, running, nowIso: instant } = this.state;
		if (!me || !tenantId || kind === running?.kind) return;
		const note = kind === 'work' ? (this.state.blocksOf(today).findLast((b) => b.kind === 'work')?.note ?? '') : '';
		const spot = (await this.captureLocation?.().catch(() => null)) ?? null;
		if (me !== this.state.me || tenantId !== this.state.tenantId) return;
		if (running) {
			await this.store.update(running.id, running.revision, {
				endsAt: instant,
				...(spot ? { endLat: spot.lat, endLng: spot.lng, endAccuracyM: spot.accuracyM } : {}),
			});
		}
		if (!kind || me !== this.state.me || tenantId !== this.state.tenantId) return;
		await this.store.create({
			userId: me,
			date: today,
			startsAt: instant,
			endsAt: null,
			kind,
			note,
			...(spot ? { startLat: spot.lat, startLng: spot.lng, startAccuracyM: spot.accuracyM } : {}),
		});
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
