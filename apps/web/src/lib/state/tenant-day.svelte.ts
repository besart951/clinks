import { calendarDateIn } from '@clinks/domain/spitex-release';
import type { Session } from '../session/session.svelte.ts';

export function tenantZone(session: Pick<Session, 'tenant'>) {
	return session.tenant?.timeZone || 'Europe/Zurich';
}

/** Refresh at minute boundaries (local midnight included) and when a background tab becomes visible. */
export class TenantDay {
	readonly #session: Pick<Session, 'tenant'>;
	#now = $state(new Date().toISOString());

	constructor(session: Pick<Session, 'tenant'>) {
		this.#session = session;
	}
	get instant() {
		return this.#now;
	}
	readonly value = $derived.by(() => calendarDateIn(this.#now, tenantZone(this.#session)));

	connect() {
		let timer: number | undefined;
		const update = () => {
			window.clearTimeout(timer);
			if (document.visibilityState === 'hidden') return;
			this.#now = new Date().toISOString();
			timer = window.setTimeout(update, 60_000 - (Date.now() % 60_000));
		};
		document.addEventListener('visibilitychange', update);
		update();
		return () => {
			document.removeEventListener('visibilitychange', update);
			window.clearTimeout(timer);
		};
	}
}
