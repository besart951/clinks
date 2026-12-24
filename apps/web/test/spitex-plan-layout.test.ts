import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { PlanLayout, labelLimits, openRowLimits } from '../src/lib/features/spitex/plan-layout.svelte.ts';

function memory(initial: Record<string, unknown> = {}) {
	const values = new Map<string, unknown>(Object.entries(initial));
	return {
		values,
		read: <T>(key: string, fallback: T) => (values.has(key) ? (values.get(key) as T) : fallback),
		write: (key: string, value: unknown) => void values.set(key, value),
		remove: (key: string) => void values.delete(key),
	};
}

describe('Spitex plan layout', () => {
	it('starts from the defaults and keeps sizes within their limits', () => {
		const layout = new PlanLayout(memory());
		assert.equal(layout.labelWidth, labelLimits.initial);
		assert.equal(layout.openHeight, openRowLimits.initial);
		layout.resizeLabel(10);
		layout.resizeOpenRow(9999);
		assert.equal(layout.labelWidth, labelLimits.min);
		assert.equal(layout.openHeight, openRowLimits.max);
	});

	it('remembers the sizes once saved and ignores broken stored values', () => {
		const preferences = memory();
		const layout = new PlanLayout(preferences);
		layout.resizeLabel(180.4);
		layout.resizeOpenRow(120);
		layout.save();
		const again = new PlanLayout(preferences);
		assert.equal(again.labelWidth, 180);
		assert.equal(again.openHeight, 120);
		const broken = new PlanLayout(memory({ 'clinks.spitex.planLayout': { labelWidth: 'wide', openHeight: -5 } }));
		assert.equal(broken.labelWidth, labelLimits.initial);
		assert.equal(broken.openHeight, openRowLimits.min);
	});

	it('shows less of a person as the column narrows, down to the avatar', () => {
		assert.equal(PlanLayout.detail(232), 'full');
		assert.equal(PlanLayout.detail(160), 'short');
		assert.equal(PlanLayout.detail(128), 'short');
		assert.equal(PlanLayout.detail(56), 'avatar');
	});
});
