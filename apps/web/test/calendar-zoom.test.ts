import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { TimeZoom, maxZoom, zoomAfterWheel } from '../src/lib/features/calendar/zoom.svelte.ts';

function memory(initial: Record<string, unknown> = {}) {
	const values = new Map<string, unknown>(Object.entries(initial));
	return {
		values,
		read: <T>(key: string, fallback: T) => (values.has(key) ? (values.get(key) as T) : fallback),
		write: (key: string, value: unknown) => void values.set(key, value),
		remove: (key: string) => void values.delete(key),
	};
}

describe('calendar zoom', () => {
	it('zooms in when the wheel turns up and out when it turns down, between the fitted day and the maximum', () => {
		const notch = zoomAfterWheel(1, -100);
		assert.ok(notch > 1.2 && notch < 1.3);
		assert.equal(zoomAfterWheel(notch, 100), 1);
		assert.equal(zoomAfterWheel(1, 100), 1);
		assert.equal(zoomAfterWheel(maxZoom, -100), maxZoom);
	});

	it('treats a wheel in lines like one in pixels', () => {
		assert.ok(Math.abs(zoomAfterWheel(1, -3, 1) - zoomAfterWheel(1, -100)) < 0.02);
	});

	it('snaps back to the fitted day when close to it', () => {
		assert.equal(zoomAfterWheel(1.05, 10), 1);
	});

	it('keeps a zoom per axis and remembers it', () => {
		const preferences = memory();
		const zoom = new TimeZoom(preferences);
		zoom.wheel('vertical', -200);
		zoom.step('horizontal', 1);
		assert.ok(zoom.of('vertical') > 1.5);
		assert.equal(zoom.of('horizontal'), 1.25);
		const again = new TimeZoom(preferences);
		assert.equal(again.of('vertical'), zoom.of('vertical'));
		zoom.step('horizontal', -1);
		assert.equal(zoom.of('horizontal'), 1);
		zoom.reset('vertical');
		assert.equal(zoom.of('vertical'), 1);
		assert.equal(new TimeZoom(preferences).of('vertical'), 1);
	});

	it('follows a pinch from where it started, within the fitted day and the maximum', () => {
		const zoom = new TimeZoom(memory());
		zoom.pinch('vertical', 1, 2);
		assert.equal(zoom.of('vertical'), 2);
		zoom.pinch('vertical', 2, 1.5);
		assert.equal(zoom.of('vertical'), 3);
		zoom.pinch('vertical', 3, 0.1);
		assert.equal(zoom.of('vertical'), 1);
		zoom.pinch('vertical', 4, 10);
		assert.equal(zoom.of('vertical'), maxZoom);
	});

	it('ignores stored values that are out of range or not numbers', () => {
		const zoom = new TimeZoom(memory({ 'calendar.zoom': { vertical: 99, horizontal: 'x' } }));
		assert.equal(zoom.of('vertical'), maxZoom);
		assert.equal(zoom.of('horizontal'), 1);
	});
});
