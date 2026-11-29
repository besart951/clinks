import type { TimeAxis } from '../../components/calendar/TimeGrid.svelte';
import { routeQuery, setQuery, type RouteUrl } from '../../navigation.ts';

/**
 * Time running top to bottom or left to right in a time grid, kept in the link (`?axis=…`) when it differs from the
 * page's default.
 */
export class AxisSetting {
	value = $state<TimeAxis>('vertical');
	readonly #url: RouteUrl;
	readonly #fallback: TimeAxis;

	constructor(url: RouteUrl, fallback: TimeAxis = 'vertical') {
		this.#url = url;
		this.#fallback = fallback;
		const asked = routeQuery(url).get('axis');
		this.value = asked === 'horizontal' || asked === 'vertical' ? asked : fallback;
	}

	set(next: TimeAxis) {
		this.value = next;
		void setQuery(this.#url, { axis: next === this.#fallback ? null : next });
	}
}
