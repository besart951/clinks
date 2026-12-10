import type { Preferences } from '../../platform/types.ts';

/** A size the planner drags, kept between `min` and `max` and remembered on this device. */
export interface SizeLimits {
	min: number;
	max: number;
	initial: number;
}

/** Width of the staff column: down to the avatar alone, up to room for long names and the week. */
export const labelLimits: SizeLimits = { min: 56, max: 360, initial: 232 };
/** Height of the open visits' row: one line of cards up to several lanes. */
export const openRowLimits: SizeLimits = { min: 40, max: 240, initial: 64 };
/** Below this the staff column shows less and the rest on hover. */
export const fullLabelWidth = 200;
/** Below this only the avatar (or the open count) is left. */
export const avatarOnlyWidth = 140;

const clamp = (value: number, limits: SizeLimits) =>
	Math.round(Math.min(limits.max, Math.max(limits.min, Number.isFinite(value) ? value : limits.initial)));

/** The planner's own layout of the Spitex plan: how wide the staff column is and how tall the open visits' row. */
/** How much a person's row label shows at a width: name, hours and week, name and hours, or the avatar. */
export type LabelDetail = 'full' | 'short' | 'avatar';

export class PlanLayout {
	labelWidth = $state(labelLimits.initial);
	openHeight = $state(openRowLimits.initial);
	readonly #preferences: Preferences;
	readonly #key = 'clinks.spitex.planLayout';

	constructor(preferences: Preferences) {
		this.#preferences = preferences;
		const stored = preferences.read<{ labelWidth?: number; openHeight?: number }>(this.#key, {});
		this.labelWidth = clamp(stored.labelWidth ?? labelLimits.initial, labelLimits);
		this.openHeight = clamp(stored.openHeight ?? openRowLimits.initial, openRowLimits);
	}

	/** How much the staff column shows at a width: everything, without the week, or the avatar only. */
	static detail(width: number): LabelDetail {
		return width >= fullLabelWidth ? 'full' : width >= avatarOnlyWidth ? 'short' : 'avatar';
	}

	resizeLabel(width: number) {
		this.labelWidth = clamp(width, labelLimits);
	}

	resizeOpenRow(height: number) {
		this.openHeight = clamp(height, openRowLimits);
	}

	save() {
		this.#preferences.write(this.#key, { labelWidth: this.labelWidth, openHeight: this.openHeight });
	}
}
