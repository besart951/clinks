<script lang="ts">
	import { canChangeVisit } from '#lib/features/spitex/plan-access';
	import { canPlanNeed } from '@clinks/domain/client-status';
	import { clientStatusOf } from '#lib/features/contacts/contact-roles';
	import { capacityAccess } from '@clinks/domain/spitex-capacity';
	import Grip from '@lucide/svelte/icons/grip-vertical';
	import Repeat from '@lucide/svelte/icons/repeat';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { selectable } from '@clinks/domain/tour-slots';
	import { minutesBetween } from '@clinks/domain/dates';
	import * as Menu from '@clinks/ui/components/ui/dropdown-menu';
	import More from '@lucide/svelte/icons/ellipsis';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import { Button } from '@clinks/ui/components/ui/button';

	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import { useWorkspace } from '#lib/workspace.svelte';

	interface OpenVisitTools {
		actions: TourActions;
		staff: Person[];
		week: (visit: Appointment, repeat: boolean) => void;
		editClient: (client: PartyView) => void;
		reserve: (visit: Appointment) => void;
		suggest: (visit: Appointment) => void;
	}

	let {
		visits,
		model,
		showGrid,
		tools,
	}: { visits: Appointment[]; model: PlanningModel; showGrid: boolean; tools: OpenVisitTools } = $props();
	const workspace = useWorkspace();
	const canWrite = $derived(canChangeVisit(workspace.session));
	const suggest = $derived(canWrite && capacityAccess((p) => workspace.session.can(p)).write);
	const selection = $derived(tools.actions.selection);
	const available = $derived(visits.filter((v) => selectable(v) && !tools.actions.pending.has(v.id)));
	const assigned = $derived(visits.filter((v) => v.assigneeId));
	const count = $derived(workspace.t('ui.ws.weekplan.count', { assigned: assigned.length, total: visits.length }));
	const client = $derived(model.clientOf(visits[0]));
	const name = $derived(client?.name || workspace.t('ui.ws.spitex.no_linked_client'));
	const canDrag = $derived(showGrid && canWrite && available.length > 0);
	let blocked = false;

	// A native dragstart targets the draggable ancestor, even on a button or a locked row.
	function rememberSource(event: PointerEvent) {
		blocked = event.target instanceof Element && !!event.target.closest('button, [draggable="false"]');
	}

	function drag(event: DragEvent, rows: Appointment[]) {
		event.stopPropagation();
		if (blocked || !canDrag || !rows.length) {
			event.preventDefault();
			return;
		}
		event.dataTransfer?.setData('text/plain', rows[0].id);
		event.dataTransfer?.setDragImage(event.currentTarget as HTMLElement, 16, 16);
		selection.group = rows;
		selection.dragging = rows[0];
		selection.focus = null;
	}
</script>

{#snippet grip(title: string)}
	<span
		aria-hidden="true"
		title={workspace.t('ui.ws.spitex.drag_visit', { title })}
		class="text-muted-foreground hover:bg-muted hover:text-foreground flex w-6 shrink-0 items-center justify-center self-stretch rounded"
	>
		<Grip class="size-4" />
	</span>
{/snippet}
<li
	data-client-visits
	class="group/visit bg-background rounded-lg border p-2 text-sm {canDrag
		? 'cursor-grab select-none active:cursor-grabbing'
		: ''}"
	draggable={canDrag}
	onpointerdowncapture={rememberSource}
	ondragstart={(event) => drag(event, available)}
	ondragend={() => {
		selection.dragging = null;
		selection.group = null;
	}}
>
	<div
		role="group"
		class="flex items-center gap-1"
		onpointerenter={() => (selection.focus = available[0] ?? null)}
		onpointerleave={() => (selection.focus = null)}
	>
		{#if canDrag}{@render grip(name)}{:else if assigned.length === visits.length}<CircleCheck
				class="text-success size-4 shrink-0"
			/>{/if}
		<p class="min-w-0 flex-1 font-medium wrap-anywhere">{name}</p>
		{#if client}
			{#if canWrite && (canPlanNeed(clientStatusOf(client)) || available.length > 0)}
				<Button
					size="icon-sm"
					variant="ghost"
					class="opacity-0 transition-opacity group-focus-within/visit:opacity-100 group-hover/visit:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 [@media(any-pointer:coarse)]:opacity-100 pointer-coarse:size-11"
					aria-label={workspace.t('ui.ws.tour.edit', { name })}
					title={workspace.t('ui.ws.tour.edit', { name })}
					onclick={() => (tools.actions.editing = visits)}
				>
					<Pencil />
				</Button>
			{/if}
			{#if workspace.session.can('contacts.write')}
				<Menu.Root>
					<Menu.Trigger
						aria-label={workspace.t('ui.ws.spitex.client_actions', { name })}
						class="hover:bg-muted rounded-md p-1.5 pointer-coarse:p-3.5"
					>
						<More class="size-4" />
					</Menu.Trigger>
					<Menu.Content>
						<Menu.Item onclick={() => tools.editClient(client)}>
							{workspace.t('ui.ws.spitex.edit_client', { name })}
						</Menu.Item>
					</Menu.Content>
				</Menu.Root>
			{/if}
		{/if}
	</div>
	<div class="flex flex-wrap items-center gap-x-1">
		{#if canWrite && client}
			<Button
				type="button"
				size="sm"
				variant="ghost"
				class="text-muted-foreground px-1 text-xs pointer-coarse:min-h-11"
				title={workspace.t('ui.ws.weekplan.edit', { name })}
				aria-label={workspace.t('ui.ws.weekplan.edit', { name })}
				onclick={() => tools.week(visits[0], false)}
			>
				<CalendarDays class="size-3.5" />{count}
			</Button>
		{:else}<span class="text-muted-foreground text-xs">{count}</span>{/if}
	</div>
	{#each visits.filter((v) => !v.assigneeId) as visit (visit.id)}
		{@const window = tools.actions.window(visit)}
		{@const draggable = canDrag && available.includes(visit)}
		{@const timing =
			(visit.durationOnly ? workspace.t('ui.ws.tour.flex') : workspace.i18n.time(visit.start)) +
			' · ' +
			workspace.t('ui.ws.tour.minutes', { count: minutesBetween(visit.start, visit.end) })}
		<div
			role="group"
			class="mt-1 flex gap-1 border-t pt-2 {draggable ? 'hover:bg-muted/50' : 'cursor-auto'}"
			{draggable}
			ondragstart={(event) => drag(event, [visit])}
			onpointerenter={() => (selection.focus = visit)}
			onpointerleave={() => (selection.focus = null)}
		>
			{#if draggable && visits.length > 1}{@render grip(visit.title)}{/if}
			<div class="min-w-0 flex-1">
				<p class="wrap-anywhere">{visit.title}</p>
				{#if visit.visitOrigin?.conflict}<p class="text-warning text-xs">
						{workspace.t('ui.ws.weekplan.blocked')}
					</p>{/if}
				<p class="text-muted-foreground text-xs tabular-nums">
					{timing}
					{#if visit.service}
						· {workspace.t(`ui.ws.spitex.service.${visit.service}`)}{/if}
				</p>
				{#if window}<p class="text-muted-foreground text-xs">
						{workspace.t('ui.ws.spitex.window', { window: window.from + '–' + window.to })}
					</p>{/if}
				<div class="mt-2 flex flex-wrap items-center gap-1">
					{#if canWrite && selectable(visit)}
						<Button
							size="sm"
							variant="outline"
							class="pointer-coarse:min-h-11"
							aria-haspopup="dialog"
							disabled={tools.actions.pending.has(visit.id)}
							aria-label={workspace.t('ui.ws.spitex.assign_to', { title: model.label(visit) + ' · ' + timing })}
							onclick={() => (tools.actions.assignment = { visitId: visit.id })}
						>
							{workspace.t('ui.ws.spitex.assign')}
						</Button>
					{/if}
					{#if visit.status === 'done'}<span class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.appointment.status.done')}
						</span>{/if}
					{#if canWrite && client && visit.seriesId && selectable(visit) && !visit.durationOnly}
						<Button
							size="icon-sm"
							variant="ghost"
							class="pointer-coarse:size-11"
							aria-label={workspace.t('ui.ws.weekplan.repeat_for', { title: visit.title })}
							title={workspace.t('ui.ws.weekplan.repeat_assign')}
							onclick={() => tools.week(visit, true)}
						>
							<Repeat />
						</Button>
					{/if}
					{#if suggest && !visit.durationOnly && visit.status !== 'done' && !visit.billedInvoiceId}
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

					{#if canWrite && (visit.reserveState || (!visit.durationOnly && visit.status !== 'done'))}<Button
							variant="ghost"
							size="sm"
							class="max-w-full pointer-coarse:min-h-11"
							onclick={() => tools.reserve(visit)}
						>
							{workspace.t(visit.reserveState ? 'ui.ws.reserve.open' : 'ui.ws.reserve.title')}
						</Button>
					{:else if visit.reserveState}<span class="text-muted-foreground text-xs">
							{workspace.t('ui.ws.reserve.open')}
						</span>{/if}
				</div>
			</div>
		</div>{/each}
	{#each assigned as visit (visit.id)}
		<p class="text-muted-foreground flex items-center gap-1 border-t py-2 text-xs wrap-anywhere" draggable="false">
			<CircleCheck class="text-success size-3 shrink-0" />{workspace.i18n.time(visit.start)} · {tools.staff.find(
				(p) => p.id === visit.assigneeId,
			)?.name ?? visit.title}
		</p>
	{/each}
</li>
