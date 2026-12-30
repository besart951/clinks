<!--
	One open visit beside the plan: who takes it («Zuweisen») and on which days it repeats («Serie»). The plan stays
	usable and shows where the visit would land. Without room beside the plan the same content opens as a sheet.
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { calendarDateIn } from '@clinks/domain/zoned-day';
	import { minutesOfDay, timeToMinutes } from '@clinks/domain/dates';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import { VisitPanelModel } from '#lib/features/spitex/visit-panel.svelte';
	import Segments from '#lib/components/common/Segments.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitCandidates from './VisitCandidates.svelte';
	import VisitPanelSeries from './VisitPanelSeries.svelte';

	let {
		actions,
		staff,
		docked,
		tools,
	}: {
		actions: TourActions;
		staff: Person[];
		/** Beside the plan; otherwise a sheet above it. */
		docked: boolean;
		tools: Record<'reserve' | 'capacity', () => void> & { reveal: (minutes: number) => void };
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	// Another visit mounts a new panel, so the visit and the plan's actions stay the same here.
	const { visitId } = untrack(() => actions.assignment!);
	const panel = untrack(() => new VisitPanelModel(workspace, actions, visitId, () => staff));
	const visit = $derived(panel.visit);
	const tab = $derived(actions.assignment?.tab ?? 'assign');
	const opener = document.activeElement;
	let title = $state<HTMLElement | null>(null);

	const heading = $derived(
		visit
			? [actions.model.clientOf(visit)?.name, visit.title].filter(Boolean).join(' · ')
			: workspace.t('ui.ws.spitex.assign'),
	);
	const facts = $derived(
		visit
			? [
					workspace.i18n.format(calendarDateIn(visit.start, actions.zone), {
						weekday: 'short',
						day: 'numeric',
						month: 'short',
					}),
					workspace.t('ui.ws.tour.minutes', { count: panel.minutes }),
					visit.arrivalWindow &&
						workspace.t('ui.ws.spitex.window', {
							window: visit.arrivalWindow.from + '–' + visit.arrivalWindow.to,
						}),
					// Only someone planning from another time zone needs to know whose clock this is.
					Intl.DateTimeFormat().resolvedOptions().timeZone === actions.zone ? null : actions.zone,
				]
					.filter(Boolean)
					.join(' · ')
			: '',
	);

	onMount(() => {
		if (docked) title?.focus({ preventScroll: true });
		const window = visit && actions.window(visit);
		if (visit) tools.reveal(window ? timeToMinutes(window.from) : minutesOfDay(visit.start));
		return () => {
			actions.selection.proposed = null;
			void tick().then(() => {
				if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body)
					opener.focus({ preventScroll: true });
			});
		};
	});
	function close() {
		if (!actions.busy) actions.assignment = null;
	}
	const content = $derived({
		// With a reserve, the next person in it takes over: the choice here is done.
		reserve: () => {
			tools.reserve();
			close();
		},
		// Back from the working hours, the panel beside the plan still offers the same visit.
		capacity: () => {
			tools.capacity();
			if (!docked) close();
		},
	});
</script>

{#snippet body()}
	<div class="border-b px-4 pb-3 [&>[role=group]]:flex [&>[role=group]>button]:flex-1">
		<Segments
			label={workspace.t('ui.ws.plan_panel.sections')}
			options={[
				{ value: 'assign', label: workspace.t('ui.ws.spitex.assign') },
				{ value: 'series', label: workspace.t('ui.ws.plan_panel.series') },
			]}
			value={tab}
			onchange={(next) => (actions.assignment = { visitId, tab: next })}
		/>
	</div>
	<div class="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 text-sm" aria-busy={actions.busy} inert={actions.busy}>
		{#if !visit}
			<p role="alert">{workspace.t('ui.ws.suggest.stale')}</p>
		{:else if tab === 'assign'}
			<VisitCandidates {panel} tools={content} />
		{:else}
			<VisitPanelSeries {actions} {visit} {staff} {close} />
		{/if}
	</div>
{/snippet}

{#if docked}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape closes the panel from any of its controls) -->
	<section
		data-visit-panel
		aria-labelledby="{uid}-title"
		class="bg-card sticky top-4 flex max-h-[max(28rem,calc(100dvh-13rem))] min-w-0 flex-col rounded-xl border shadow-sm print:hidden"
		onkeydown={(event) => {
			if (event.key === 'Escape' && !event.defaultPrevented) close();
		}}
	>
		<header class="grid gap-0.5 p-4 pb-3">
			<div class="flex items-start gap-2">
				<h2
					bind:this={title}
					id="{uid}-title"
					tabindex="-1"
					class="min-w-0 flex-1 text-base font-semibold wrap-anywhere outline-none"
				>
					{heading}
				</h2>
				<Button size="icon-sm" variant="ghost" aria-label={workspace.t('ui.ws.close')} onclick={close}>
					<X />
				</Button>
			</div>
			<p class="text-muted-foreground text-sm tabular-nums">{facts}</p>
		</header>
		{@render body()}
	</section>
{:else}
	<Sheet.Root bind:open={() => true, (open) => !open && close()}>
		<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full gap-0 data-[side=right]:sm:max-w-md">
			<Sheet.Header class="pe-12 pb-3 [@media(max-height:480px)]:py-2">
				<Sheet.Title class="wrap-anywhere">{heading}</Sheet.Title>
				<Sheet.Description class="tabular-nums">{facts}</Sheet.Description>
			</Sheet.Header>
			{@render body()}
		</Sheet.Content>
	</Sheet.Root>
{/if}
