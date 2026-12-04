<script lang="ts">
	import { timeOfDay } from '@clinks/domain/dates';
	import type { WorkBlock } from '@clinks/domain/work-time';
	import { formatMinutes } from '#lib/features/time/time-tracking.svelte';
	import { workBlockKindLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The day as a bar from 06:00 to 21:00: work dark, breaks amber, a running block with a live dot. */
	let { blocks, now, compact = false }: { blocks: WorkBlock[]; now: number; compact?: boolean } = $props();
	const workspace = useWorkspace();
	const from = 6 * 60,
		to = 21 * 60;
	const ticks = ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'];
	const minutesOf = (iso: string) => {
		const d = new Date(iso);
		return d.getHours() * 60 + d.getMinutes();
	};
	const segments = $derived(
		blocks.map((block) => {
			const start = Math.min(to, Math.max(from, minutesOf(block.startsAt)));
			const end = Math.min(
				to,
				Math.max(start + 4, block.endsAt ? minutesOf(block.endsAt) : minutesOf(new Date(now).toISOString())),
			);
			const duration = Math.round(
				((block.endsAt ? Date.parse(block.endsAt) : now) - Date.parse(block.startsAt)) / 60000,
			);
			return {
				id: block.id,
				left: ((start - from) / (to - from)) * 100,
				width: ((end - start) / (to - from)) * 100,
				kind: block.kind,
				running: block.endsAt === null,
				title: `${timeOfDay(block.startsAt)}–${block.endsAt ? timeOfDay(block.endsAt) : workspace.t('ui.ws.time.running')} · ${workspace.t(workBlockKindLabels[block.kind])} (${formatMinutes(duration)})`,
			};
		}),
	);
	const summary = $derived(segments.map((s) => s.title).join(', ') || workspace.t('ui.ws.time.blocks_empty'));
</script>

<div class="grid gap-1.5">
	<div
		class="bg-muted/60 relative w-full rounded-lg border {compact ? 'h-6' : 'h-8'}"
		role="img"
		aria-label="{workspace.t('ui.ws.time.timeline')}: {summary}"
	>
		{#each segments as segment (segment.id)}
			<span
				class="absolute inset-y-1 rounded-[4px] {segment.kind === 'break'
					? 'bg-amber-400 dark:bg-amber-500/80'
					: 'bg-foreground/85'}"
				style:left="{segment.left}%"
				style:width="max({segment.width}%, 3px)"
				title={segment.title}
			>
				{#if segment.running}<span
						class="absolute top-1/2 right-1 size-1.5 -translate-y-1/2 animate-pulse rounded-full bg-emerald-400 motion-reduce:animate-none"
					></span>{/if}
			</span>
		{/each}
	</div>
	{#if !compact}<div class="text-muted-foreground flex justify-between text-[11px] tabular-nums" aria-hidden="true">
			{#each ticks as tick (tick)}<span>{tick}</span>{/each}
		</div>{/if}
</div>
