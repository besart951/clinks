<script lang="ts">
	import { cn } from '../utils.js';

	let {
		label,
		controls,
		value,
		min,
		max,
		onresize,
		oncommit,
		orientation = 'vertical',
		reversed = false,
		class: className,
		style,
	}: {
		label: string;
		controls: string;
		value: number;
		min: number;
		max: number;
		onresize: (width: number) => void;
		oncommit?: (width: number) => void;
		/** `vertical` (default): a line between columns, dragged sideways for a width. `horizontal`: between rows, for a height. */
		orientation?: 'vertical' | 'horizontal';
		/** The handle sits on the leading edge: dragging towards the start makes the panel larger. */
		reversed?: boolean;
		class?: string;
		/** E.g. a height that differs from the parent's. */
		style?: string;
	} = $props();

	const across = $derived(orientation === 'horizontal');
	let drag = $state<{ id: number; x: number; width: number } | null>(null);
	/** The pointer's position along the resized dimension. */
	const along = (event: PointerEvent) => (across ? event.clientY : event.clientX) * (reversed ? -1 : 1);

	function clamp(width: number) {
		return Math.round(Math.max(min, Math.min(max, width)));
	}

	function start(event: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (!event.isPrimary || event.button !== 0 || drag) return;
		event.preventDefault();
		event.currentTarget.focus({ preventScroll: true });
		event.currentTarget.setPointerCapture(event.pointerId);
		drag = { id: event.pointerId, x: along(event), width: value };
	}

	function move(event: PointerEvent) {
		if (drag?.id !== event.pointerId) return;
		const next = clamp(drag.width + along(event) - drag.x);
		if (next !== value) onresize(next);
	}

	function finish(event: PointerEvent) {
		if (drag?.id !== event.pointerId) return;
		const width = clamp(drag.width + along(event) - drag.x);
		const changed = width !== drag.width;
		drag = null;
		if (width !== value) onresize(width);
		if (changed) oncommit?.(width);
	}

	function cancel(event: PointerEvent) {
		if (drag?.id !== event.pointerId) return;
		const width = clamp(drag.width);
		drag = null;
		if (width !== value) onresize(width);
	}

	function keydown(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || drag) return;
		let width: number;
		switch (event.key) {
			case across ? 'ArrowUp' : 'ArrowLeft':
				width = value + (reversed ? 16 : -16);
				break;
			case across ? 'ArrowDown' : 'ArrowRight':
				width = value + (reversed ? -16 : 16);
				break;
			case 'Home':
				width = min;
				break;
			case 'End':
				width = max;
				break;
			default:
				return;
		}
		event.preventDefault();
		const next = clamp(width);
		if (next === value) return;
		onresize(next);
		oncommit?.(next);
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (A focusable ARIA window splitter is a widget operated by arrow keys and a captured pointer.) -->
<div
	role="separator"
	tabindex="0"
	aria-label={label}
	title={label}
	aria-controls={controls}
	aria-orientation={orientation}
	aria-keyshortcuts={across ? 'ArrowUp ArrowDown Home End' : 'ArrowLeft ArrowRight Home End'}
	aria-valuemin={min}
	aria-valuemax={max}
	aria-valuenow={value}
	aria-valuetext={`${value} px`}
	data-dragging={drag ? '' : undefined}
	class={cn(
		'group absolute z-10 flex touch-none items-center justify-center select-none focus-visible:outline-none',
		across
			? 'inset-x-0 bottom-0 h-3 translate-y-1/2 cursor-row-resize'
			: 'inset-y-0 right-0 w-3 translate-x-1/2 cursor-col-resize',
		className,
	)}
	{style}
	onpointerdown={start}
	onpointermove={move}
	onpointerup={finish}
	onpointercancel={cancel}
	onlostpointercapture={cancel}
	onkeydown={keydown}
>
	<span
		aria-hidden="true"
		class="bg-border group-hover:bg-ring group-focus-visible:bg-ring group-focus-visible:ring-ring group-focus-visible:ring-2 group-data-dragging:bg-ring rounded-full {across
			? 'h-1 w-8'
			: 'h-8 w-1'}"
	></span>
</div>
