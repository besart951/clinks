<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { frame, days, visibleDays }: { frame: HTMLDivElement; days: number; visibleDays: number } = $props();
	const workspace = useWorkspace();
	let left = $state(0);
	let dayWidth = $state(1);
	const offset = $derived(Math.min(days - visibleDays, Math.max(0, Math.round(left / dayWidth))));
	const first = $derived(offset + 1);
	const last = $derived(offset + visibleDays);

	// Swiping and the buttons share the same position. Snap a button press to a complete column.
	$effect(() => {
		const measure = () => {
			dayWidth = (frame.scrollWidth - frame.clientWidth) / (days - visibleDays) || 1;
			left = frame.scrollLeft;
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(frame);
		frame.addEventListener('scroll', measure);
		return () => {
			observer.disconnect();
			frame.removeEventListener('scroll', measure);
		};
	});

	function move(direction: number) {
		frame.scrollTo({ left: (offset + direction * visibleDays) * dayWidth });
	}
</script>

<div class="mb-1 flex items-center justify-between gap-2 print:hidden">
	<Button
		variant="outline"
		size="icon"
		aria-label={workspace.t('ui.ws.calendar.previous_days')}
		aria-controls={frame.id}
		disabled={left <= 1}
		onclick={() => move(-1)}
	>
		<ChevronLeft />
	</Button>
	<span class="text-muted-foreground text-xs font-medium tabular-nums" aria-live="polite">
		{workspace.t('ui.ws.calendar.visible_days', { first, last, total: days })}
	</span>
	<Button
		variant="outline"
		size="icon"
		aria-label={workspace.t('ui.ws.calendar.next_days')}
		aria-controls={frame.id}
		disabled={left >= dayWidth * (days - visibleDays) - 1}
		onclick={() => move(1)}
	>
		<ChevronRight />
	</Button>
</div>
