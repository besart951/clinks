<!--
	Who can take the visit at the chosen start: free people first, then those without confirmed hours, then everyone else
	with the reason. Pointing at a person or focusing their button shows the visit in their row of the plan.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CalendarSearch from '@lucide/svelte/icons/calendar-search';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import { minutesToTime, timeToMinutes } from '@clinks/domain/dates';
	import { capacityAccess } from '@clinks/domain/spitex-capacity';
	import { dayTargetMinutes, workHours } from '#lib/features/spitex/load';
	import { candidateGroups, type Candidate, type VisitPanelModel } from '#lib/features/spitex/visit-panel.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { panel, tools }: { panel: VisitPanelModel; tools: Record<'reserve' | 'capacity', () => void> } = $props();
	const workspace = useWorkspace();
	const canCheckHours = $derived(capacityAccess((permission) => workspace.session.can(permission)).read);
	const available = $derived(panel.candidates.some((candidate) => candidate.placement));
	const end = $derived(panel.time ? minutesToTime((timeToMinutes(panel.time) + panel.minutes) % 1440) : '');
	const window = $derived(panel.visit?.arrivalWindow);
	const place = $derived(
		window && workspace.t(panel.outside ? 'ui.ws.spitex.drop_outside' : 'ui.ws.plan_panel.inside'),
	);
	/** One way to the working hours is enough: at the first group that depends on them. */
	const checkAt = $derived((['unclear', 'unavailable'] as const).find((group) => panel.in(group).length));
</script>

{#snippet card(candidate: Candidate, best: boolean)}
	{@const { person, placement } = candidate}
	{@const color = person.avatarColor}
	<li
		class="grid gap-2 rounded-lg border p-3 {placement ? '' : 'border-dashed'} {best
			? 'border-success/50 tint-success'
			: ''}"
		onpointerenter={() => panel.point(candidate)}
		onpointerleave={() => panel.point(null)}
	>
		<div class="flex items-center gap-2.5">
			<span
				class="grid size-8 shrink-0 place-items-center rounded-full border-2 text-[11px] font-semibold"
				style:border-color={color}
				style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
				aria-hidden="true"
			>
				{personBadge(person.name).initials}
			</span>
			<div class="min-w-0 flex-1">
				<p class="font-medium wrap-anywhere">{person.name}</p>
				<p class="text-muted-foreground text-xs tabular-nums">
					{workHours(candidate.planned)} / {workHours(dayTargetMinutes)} h
				</p>
			</div>
			{#if placement}
				<Button
					size="sm"
					variant={best ? 'default' : 'outline'}
					class="pointer-coarse:min-h-11"
					aria-label={workspace.t('ui.ws.plan_panel.assign_to', { name: person.name })}
					onfocus={() => panel.point(candidate)}
					onblur={() => panel.point(null)}
					onclick={() => panel.assign(candidate)}
				>
					{workspace.t('ui.ws.spitex.assign')}
				</Button>
			{/if}
		</div>
		{#if candidate.note}<p class="text-muted-foreground text-xs wrap-anywhere">{candidate.note}</p>{/if}
	</li>
{/snippet}

<div class="grid min-w-0 gap-4">
	<div class="grid gap-1.5">
		<label class="grid gap-1.5 font-medium">
			{workspace.t('ui.ws.tour.target')}
			<Input
				type="time"
				required
				class="font-normal tabular-nums"
				value={panel.time}
				oninput={(event) => panel.setTime(event.currentTarget.value)}
			/>
		</label>
		{#if panel.time}
			<p
				role="status"
				class="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium tabular-nums {panel.outside
					? 'border-warning/60 tint-warning text-warning'
					: window
						? 'border-success/60 tint-success text-success'
						: 'text-muted-foreground'}"
			>
				{#if panel.outside}<TriangleAlert class="size-4 shrink-0" aria-hidden="true" />{:else if window}<Check
						class="size-4 shrink-0"
						aria-hidden="true"
					/>{/if}
				{[panel.time + '–' + end, place].filter(Boolean).join(' · ')}
			</p>
		{/if}
		{#if panel.error}<p role="alert" class="text-destructive">{panel.error}</p>{/if}
	</div>

	{#if !panel.actions.model.slots}
		<div role="alert" class="grid justify-items-start gap-2 rounded-lg border border-dashed p-3">
			{workspace.t('ui.ws.tour.unavailable')}
			<Button variant="outline" size="sm" onclick={() => panel.actions.model.resource.reload(true)}>
				{workspace.t('ui.ws.tour.retry')}
			</Button>
		</div>
	{:else if panel.time && !available}
		<div role="status" class="grid justify-items-center gap-1 rounded-lg border border-dashed p-4 text-center">
			<CalendarSearch class="text-muted-foreground size-6" aria-hidden="true" />
			<p class="font-medium">{workspace.t('ui.ws.suggest.empty')}</p>
			<p class="text-muted-foreground">{workspace.t('ui.ws.plan_panel.empty_hint')}</p>
		</div>
	{/if}

	{#each candidateGroups as group (group)}
		{@const people = panel.in(group)}
		{#if people.length}
			<section class="grid gap-2" aria-labelledby="candidates-{group}">
				<div class="flex min-h-7 items-center justify-between gap-2">
					<h3 id="candidates-{group}" class="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
						{workspace.t(`ui.ws.plan_panel.group.${group}`)}
					</h3>
					{#if group === checkAt && canCheckHours}
						<Button variant="link" size="xs" class="pointer-coarse:min-h-11" onclick={tools.capacity}>
							{workspace.t('ui.ws.suggest.windows')}
						</Button>
					{/if}
				</div>
				<ul class="grid gap-2">
					{#each people as candidate, index (candidate.person.id)}
						{@render card(candidate, group === 'recommended' && index === 0)}
					{/each}
				</ul>
			</section>
		{/if}
	{/each}

	<div class="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
		<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.suggest.note')}</p>
		{#if panel.visit && !panel.visit.durationOnly}
			<Button variant="ghost" size="sm" class="pointer-coarse:min-h-11" onclick={tools.reserve}>
				{workspace.t('ui.ws.reserve.title')}
			</Button>
		{/if}
	</div>
</div>
