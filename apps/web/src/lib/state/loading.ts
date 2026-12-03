/** How long loading runs before its placeholder shows. Keep in step with `.loading-defer` in `kit.css`. */
export const placeholderDelay = 300;
/** Once the placeholder is on screen it stays this long, so it does not blink away. */
export const placeholderMinimum = 400;

/**
 * How long finished data waits before it replaces the placeholder. Nothing when the answer came before the
 * placeholder showed; otherwise the rest of the placeholder's minimum time on screen.
 */
export function placeholderHold(elapsed: number): number {
	if (elapsed < placeholderDelay) return 0;
	return Math.max(0, placeholderDelay + placeholderMinimum - elapsed);
}
