<!--
	An open visit in the tour plan's list: the client, the arrival window and the service. Drag it by its grip onto a
	person's row, or pick someone under «Zuweisen» (the keyboard and screen-reader way); a reserve visit opens its
	request instead. Pointing at it shows the arrival window in the plan.
-->
<script lang="ts">
	import { capacityAccess } from '@clinks/domain/spitex-capacity';
	import Repeat from '@lucide/svelte/icons/repeat-2';
	import Grip from '@lucide/svelte/icons/grip-vertical';

	import type { UserId } from '@clinks/domain/ids';
	import type { Appointment } from '@clinks/domain/appointments';
	import { Button } from '@clinks/ui/components/ui/button';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import type { GridSelection } from '#lib/features/calendar/time-grid.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';

	import { useWorkspace } from '#lib/workspace.svelte';

	interface OpenVisitTools {
		/** Everyone who can take the visit, for «Zuweisen». */
		staff: Person[];
		repeat: (visit: Appointment) => void;
		reserve: (visit: Appointment) => void;
		suggest: (visit: Appointment) => void;
	}

	let {
		visit,
		model,
		selection,
		tools,
	}: { visit: Appointment; model: PlanningModel; selection: GridSelection; tools: OpenVisitTools } = $props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	const suggest = $derived(
		canWrite &&
			visit.status !== 'done' &&
			visit.status !== 'cancelled' &&
			capacityAccess((p) => workspace.session.can(p)).write,
	);

	const client = $derived(model.clientOf(visit));
	const name = $derived(client?.name || workspace.t('ui.ws.spitex.no_linked_client'));
	const arrival = $derived(
		visit.arrivalWindow ? `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}` : workspace.i18n.time(visit.start),
	);

	/** Drags the whole card, not just the handle, so the drag image shows what is being assigned. */
	function drag(event: DragEvent) {
		const card = (event.currentTarget as HTMLElement).closest('[data-visit]');
		if (card) event.dataTransfer?.setDragImage(card, 16, 16);
		event.dataTransfer?.setData('text/plain', visit.id);
		selection.dragging = visit;
		selection.focus = null;
	}
</script>

<div
	data-visit
	role="group"
	aria-label={name}
	class="relative border-t py-2 px-1 text-sm {canWrite && !visit.reserveState ? 'ps-7' : ''} {selection.dragging?.id ===
	visit.id
		? 'opacity-40'
		: ''}"
	onpointerenter={() => (selection.focus = visit)}
	onpointerleave={() => (selection.focus = null)}
>
	{#if canWrite && !visit.reserveState}
		<!-- Pointer only; «Zuweisen» below is the keyboard and screen-reader way to do the same. -->
		<span
			draggable="true"
			aria-hidden="true"
			title={workspace.t('ui.ws.spitex.drag_visit', { title: name })}
			class="text-muted-foreground hover:bg-muted hover:text-foreground absolute inset-y-1 start-1 flex w-5 cursor-grab items-center justify-center rounded select-none active:cursor-grabbing"
			ondragstart={drag}
			ondragend={() => (selection.dragging = null)}
		>
			<Grip class="size-4" />
		</span>
	{/if}

	<p class="font-medium tabular-nums">{workspace.i18n.time(visit.start)}–{workspace.i18n.time(visit.end)}</p>
	<p class="text-muted-foreground text-xs [overflow-wrap:anywhere]">
		{visit.title}{#if visit.service}
			· {workspace.t(`ui.ws.spitex.service.${visit.service}`)}{/if}
	</p>
	{#if visit.arrivalWindow}<p class="text-muted-foreground text-xs">
			{workspace.t('ui.ws.spitex.window', { window: arrival })}
		</p>{/if}
	{#if visit.visitOrigin?.conflict}<p class="text-warning text-xs">{workspace.t('ui.ws.weekplan.blocked')}</p>{/if}
	{#if canWrite && (!visit.reserveState || suggest)}
		<div class="mt-2 flex flex-wrap items-center gap-1.5">
			{#if !visit.reserveState}
				<SearchPicker
					value=""
					size="sm"
					class="w-auto max-w-full pointer-coarse:min-h-11"
					display={workspace.t('ui.ws.spitex.assign')}
					searchLabel={workspace.t('ui.ws.spitex.assign_to', { title: name })}
					options={model.candidates(visit, tools.staff).map(({ person, slot }) => ({
						value: person.id,
						label: person.name,
						detail: [person.jobTitle, slot ? workspace.i18n.time(slot) : workspace.t('ui.ws.spitex.no_slot')]
							.filter(Boolean)
							.join(' · '),
					}))}
					onchange={(id) => void model.assignTo(visit, id as UserId)}
				/>
			{/if}
			{#if visit.seriesId && !visit.reserveState}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.weekplan.repeat_for', { title: visit.title })}
					title={workspace.t('ui.ws.weekplan.repeat_assign')}
					onclick={() => tools.repeat(visit)}
				>
					<Repeat />
				</Button>
			{/if}
			{#if suggest}
				<Button
					size="sm"
					variant="outline"
					class="max-w-full pointer-coarse:min-h-11"
					aria-haspopup="dialog"
					aria-label={workspace.t('ui.ws.suggest.for', { name })}
					onclick={() => tools.suggest(visit)}
				>
					{workspace.t('ui.ws.suggest.open')}
				</Button>
			{/if}
		</div>
	{/if}
	{#if canWrite && (visit.reserveState || visit.status !== 'done')}<Button
			variant="ghost"
			size="sm"
			class="mt-2 max-w-full"
			onclick={() => tools.reserve(visit)}
		>
			{workspace.t(visit.reserveState ? 'ui.ws.reserve.open' : 'ui.ws.reserve.title')}
		</Button>
	{:else if visit.reserveState}<span class="text-muted-foreground text-xs">
			{workspace.t('ui.ws.reserve.open')}
		</span>{/if}
</div>
