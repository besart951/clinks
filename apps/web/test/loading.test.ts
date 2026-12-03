import { describe, expect, it } from 'vitest';
import { placeholderHold } from '../src/lib/state/loading';

describe('placeholder hold', () => {
	it('does not hold back an answer that came before the placeholder showed', () => {
		expect(placeholderHold(0)).toBe(0);
		expect(placeholderHold(299)).toBe(0);
	});

	it('keeps a placeholder that just appeared for the rest of its minimum time', () => {
		expect(placeholderHold(300)).toBe(400);
		expect(placeholderHold(450)).toBe(250);
	});

	it('lets go once the placeholder has been seen long enough', () => {
		expect(placeholderHold(700)).toBe(0);
		expect(placeholderHold(5000)).toBe(0);
	});
});
