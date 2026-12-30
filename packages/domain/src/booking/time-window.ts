import type { AvailabilityInput } from './booking.ts';

export const minute = 60_000;
type Buffers = Pick<AvailabilityInput['type'], 'bufferAfterMinutes' | 'bufferBeforeMinutes'>;

/** The same half-open interval is advertised, held and checked at confirmation. */
export function bufferedWindow(start: number, end: number, type?: Buffers) {
	return {
		start: start - (type?.bufferBeforeMinutes ?? 0) * minute,
		end: end + (type?.bufferAfterMinutes ?? 0) * minute,
	};
}

export function intersects(a: number, b: number, c: number, d: number) {
	return a < d && c < b;
}
