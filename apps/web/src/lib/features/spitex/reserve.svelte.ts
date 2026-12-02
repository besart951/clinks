import type { ReserveView } from '@clinks/contracts/spitex-reserve';
import type { VisitReserveRepository } from '../../data/spitex-reserve.ts';

export class VisitReserveModel {
	view = $state.raw<ReserveView | null>(null);
	draft = $state.raw<string[] | null>(null);
	busy = $state(false);
	error = $state('');
	constructor(
		private readonly repo: VisitReserveRepository,
		private readonly id: string,
		private readonly message: (e: unknown) => string,
	) {}

	get firstPending() {
		return this.view?.candidates.find((c) => c.status === 'pending')?.userId;
	}
	get dirty() {
		return (
			this.draft !== null &&
			(this.draft.length !== this.view?.candidates.length ||
				this.draft.some((id, index) => id !== this.view?.candidates[index].userId))
		);
	}
	edit() {
		this.draft = this.view?.confirmedUserId ? [] : (this.view?.candidates.map((c) => c.userId) ?? []);
	}
	move(userId: string, offset: number) {
		if (!this.draft) return;
		const next = [...this.draft];
		const index = next.indexOf(userId);
		const dest = index + offset;
		if (index < 0 || dest < 0 || dest >= next.length) return;
		[next[index], next[dest]] = [next[dest], next[index]];
		this.draft = next;
	}
	add(userId: string) {
		if (this.draft && !this.draft.includes(userId) && this.view?.eligibleUserIds.includes(userId))
			this.draft = [...this.draft, userId];
	}
	remove(userId: string) {
		this.draft = this.draft?.filter((id) => id !== userId) ?? null;
	}
	load() {
		return this.request(() => this.repo.get(this.id));
	}
	save() {
		const current = this.view,
			ids = this.draft;
		if (current && ids) return this.request(() => this.repo.save(this.id, current.revision, ids));
	}
	decide(action: 'confirm' | 'decline') {
		const current = this.view,
			next = this.firstPending;
		if (current && next) return this.request(() => this.repo.decide(this.id, current.revision, next, action));
	}
	private async request(work: () => Promise<ReserveView>) {
		if (this.busy) return;
		this.busy = true;
		this.error = '';
		try {
			this.view = await work();
			this.draft = null;
		} catch (error) {
			this.error = this.message(error);
		} finally {
			this.busy = false;
		}
	}
}
