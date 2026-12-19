import type { TimeAxis } from './grid-types';
import { routeQuery, setQuery, type RouteUrl } from '../../navigation.ts';

/**
 * Time running top to bottom or left to right in a time grid, kept in the link (`?axis=…`) when it differs from the
 * page's default.
 */
export class AxisSetting {
	value = $state<TimeAxis>('vertical');
	readonly #route: { readonly url: RouteUrl };
	readonly #fallback: TimeAxis;

	constructor(route: { readonly url: RouteUrl }, fallback: TimeAxis = 'vertical') {
		this.#route = route;
		this.#fallback = fallback;
		const asked = routeQuery(route.url).get('axis');
		this.value = asked === 'horizontal' || asked === 'vertical' ? asked : fallback;
	}

	set(next: TimeAxis) {
		this.value = next;
		void setQuery(this.#route.url, { axis: next === this.#fallback ? null : next });
	}
}
