<!-- Under a single day: how many appointments, how many hours, and how many are still open (without anyone). -->
<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';

	let { summary }: { summary: { count: number; minutes: number; open: number } } = $props();
	const workspace = useWorkspace();
	const hours = $derived((summary.minutes / 60).toLocaleString(workspace.i18n.locale, { maximumFractionDigits: 1 }));
</script>

<dl class="bg-card mt-3 grid grid-cols-3 divide-x rounded-xl border py-3 text-center">
	<div class="px-2">
		<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_count')}</dt>
		<dd class="text-lg font-semibold tabular-nums">{summary.count}</dd>
	</div>
	<div class="px-2">
		<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_time')}</dt>
		<dd class="text-lg font-semibold tabular-nums">{workspace.t('ui.ws.calendar.hours', { hours })}</dd>
	</div>
	<div class="px-2">
		<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.calendar.summary_open')}</dt>
		<dd class="text-lg font-semibold tabular-nums {summary.open > 0 ? 'text-warning' : ''}">{summary.open}</dd>
	</div>
</dl>
