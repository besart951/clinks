<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Button } from '@clinks/ui/components/ui/button';
	import DateJump from './DateJump.svelte';
	import type { CalendarPeriod } from '#lib/features/calendar/calendar-period.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Phones: previous · the period on show, to tap for the small calendar · next. */
	let {
		period,
		label,
	}: {
		period: Pick<CalendarPeriod, 'unit' | 'anchor' | 'jumps' | 'pick' | 'go'>;
		label: string;
	} = $props();
	const workspace = useWorkspace();
</script>

<div class="flex items-center gap-1">
	<Button
		variant="outline"
		size="icon"
		class="size-11 shrink-0"
		onclick={() => period.go(-1)}
		aria-label={workspace.t('ui.ws.calendar.previous')}
	>
		<ChevronLeft class="size-5" />
	</Button>
	<div class="@container/period flex min-w-0 flex-1 justify-center">
		<DateJump {period} {label} />
	</div>
	<Button
		variant="outline"
		size="icon"
		class="size-11 shrink-0"
		onclick={() => period.go(1)}
		aria-label={workspace.t('ui.ws.calendar.next')}
	>
		<ChevronRight class="size-5" />
	</Button>
</div>
