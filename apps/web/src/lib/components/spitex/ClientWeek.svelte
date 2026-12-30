<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { minutesBetween, addDays, startOfWeek } from '@clinks/domain/dates';
	import { calendarDatesIn } from '@clinks/domain/zoned-day';
	import { visitClock } from '#lib/features/spitex/visit-plan';
	import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { SeriesId } from '@clinks/domain/ids';
	import type { PartyView } from '#lib/data/parties/directory';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { clientStatusOf } from '#lib/features/contacts/contact-roles';
	import { Resource } from '#lib/state/resource.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import AppointmentSheet from '#lib/components/calendar/AppointmentSheet.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import VisitNeeds from './VisitNeeds.svelte';
	import VisitRules from './VisitRules.svelte';
	import VisitSeries from './VisitSeries.svelte';
	import TourEditor from './TourEditor.svelte';
	import { selectable } from '@clinks/domain/tour-slots';
	let {
		client,
		staff,
		initial,
		tools,
	}: {
		client: PartyView;
		staff: Person[];
		initial: { visit: Appointment; repeat: boolean };
		tools: { close: () => void; tour: TourActions };
	} = $props();
	const workspace = useWorkspace();
	const plan = $derived(tools.tour.model.resource.data);
	let editor: AppointmentSheet;
	const zone = workspace.session.tenant?.timeZone ?? 'Europe/Zurich';
	const dayOf = calendarDatesIn(zone);
	const today = () => dayOf(new Date().toISOString());
	const clock = visitClock(zone);
	const partyId = untrack(() => client.id);
	const status = $derived(clientStatusOf(client));
	const first = untrack(() => initial.visit);
	let monday = $state(startOfWeek(dayOf(first.start)));
	let flexible = $state.raw<Appointment | null>(null);
	let selected = $state<string | null>(first.id);
	let creating = $state.raw<{ date: string; seed?: Appointment } | null>(null);
	let editing = $state.raw<{ series: SeriesId; visit: Appointment; assign: boolean } | null>(
		untrack(() => (initial.repeat && first.seriesId ? { series: first.seriesId, visit: first, assign: true } : null)),
	);
	const resource = new Resource(workspace.changes, ['visitNeeds', 'appointments'], async () => {
		const [visits, needs] = await Promise.all([
			workspace.api.appointments.list((v) => v.kind === 'spitex' && v.partyId === partyId),
			workspace.api.visitNeeds.list((n) => n.partyId === partyId && !n.retired),
		]);
		return { visits: visits.sort((a, b) => a.start.localeCompare(b.start)), needs };
	});
	onMount(() => {
		workspace.recordAccess.opened(partyId, 'client');
		return resource.connect();
	});
	function move(days: number) {
		monday = addDays(monday, days);
		selected = null;
	}
	const range = $derived(workspace.i18n.date(monday) + ' – ' + workspace.i18n.date(addDays(monday, 6)));
</script>

<Sheet.Root
	open={true}
	onOpenChange={(v) => {
		if (!v) tools.close();
	}}
>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full min-w-0 gap-0 data-[side=right]:sm:max-w-xl">
		<Sheet.Header class="border-b pe-12">
			<Sheet.Title class="[overflow-wrap:anywhere]">{workspace.t('ui.ws.weekplan.title')} · {client.name}</Sheet.Title>
			<Sheet.Description>{range}</Sheet.Description>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
			<AsyncView {resource}>
				{#snippet children(data)}
					{@const ruleNeed = data.needs.find((n) => n.id === editing?.series)}
					{#if flexible}
						<TourEditor
							{partyId}
							from={dayOf(flexible.start)}
							source={{
								canRepeat: canPlanNeed(status),
								staff,
								today: today(),
								name: client.name,
								needs: data.needs,
								visits: data.visits.filter((v) => v.status !== 'cancelled'),
								focusId: flexible.id,
								reload: () => resource.reload(true),
							}}
							close={() => (flexible = null)}
						/>
					{/if}
					{#if creating}
						<VisitNeeds {partyId} {status} needs={[]} embedded={{ ...creating, done: () => (creating = null) }} />
					{:else if editing && ruleNeed}
						{@const rows = data.visits.filter((v) => v.seriesId === ruleNeed.id)}
						{#if editing.assign}
							<Button variant="ghost" size="sm" class="mb-3 pointer-coarse:min-h-11" onclick={() => (editing = null)}>
								<ChevronLeft />{workspace.t('ui.ws.weekplan.title')}
							</Button>
							<VisitSeries
								source={{ visit: editing.visit, need: ruleNeed, rows }}
								{staff}
								close={() => (editing = null)}
							/>
						{:else}
							<VisitRules
								need={ruleNeed}
								{staff}
								context={{ visit: editing.visit, rows }}
								close={() => (editing = null)}
							/>
						{/if}
					{:else}
						<div class="mb-3 flex items-center justify-between gap-1">
							<Button
								variant="outline"
								size="icon-sm"
								class="pointer-coarse:size-11"
								aria-label={workspace.t('ui.ws.weekplan.prev')}
								onclick={() => move(-7)}
							>
								<ChevronLeft />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								class="pointer-coarse:min-h-11"
								onclick={() => (monday = startOfWeek(today()))}
							>
								{workspace.t('ui.ws.weekplan.current')}
							</Button>
							<Button
								variant="outline"
								size="icon-sm"
								class="pointer-coarse:size-11"
								aria-label={workspace.t('ui.ws.weekplan.next')}
								onclick={() => move(7)}
							>
								<ChevronRight />
							</Button>
						</div>
						{#each Array.from({ length: 7 }, (_, i) => addDays(monday, i)) as date (date)}
							{@const visits = data.visits.filter((v) => v.status !== 'cancelled' && dayOf(v.start) === date)}
							{@const day = workspace.i18n.format(date, { weekday: 'long', day: 'numeric', month: 'short' })}
							<section class="border-t py-2">
								<div class="flex items-center justify-between gap-2">
									<h3 class="font-semibold {date === today() ? 'text-primary' : ''}">{day}</h3>
									{#if canPlanVisit(status)}<Button
											variant="ghost"
											size="icon-sm"
											class="pointer-coarse:size-11"
											aria-label={workspace.t('ui.ws.weekplan.add', { day })}
											onclick={() => (creating = { date })}
										>
											<Plus />
										</Button>{/if}
								</div>
								{#each visits as visit (visit.id)}
									{@const active = selected === visit.id}
									{@const series = visit.seriesId}
									{@const need = data.needs.find((n) => n.id === series)}
									{@const person = staff.find((p) => p.id === visit.assigneeId)}
									<div class="mt-1 overflow-hidden rounded-lg border {active ? 'border-primary/60 bg-primary/5' : ''}">
										<button
											type="button"
											class="hover:bg-muted flex w-full pointer-coarse:min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 p-2 text-start focus-visible:outline-2 focus-visible:-outline-offset-2"
											aria-expanded={active}
											onclick={() => (selected = active ? null : visit.id)}
										>
											<span class="font-medium tabular-nums">
												{#if visit.durationOnly && !visit.assigneeId}
													{workspace.t('ui.ws.tour.flex')} · {workspace.t('ui.ws.tour.minutes', {
														count: minutesBetween(visit.start, visit.end),
													})}
												{:else}{clock.format(new Date(visit.start))}–{clock.format(new Date(visit.end))}{/if}
											</span>
											<span class="min-w-0 flex-auto [overflow-wrap:anywhere]">{visit.title}</span>
											<span class="text-muted-foreground min-w-0 text-xs wrap-anywhere">
												{visit.status === 'done'
													? workspace.t('ui.ws.appointment.status.done')
													: (person?.name ??
														(visit.assigneeId
															? workspace.t('ui.ws.weekplan.assigned')
															: workspace.t('ui.ws.weekplan.open')))}
											</span>
										</button>
										{#if active}
											<div class="flex flex-wrap gap-1 px-2 pb-2 empty:hidden pointer-coarse:[&>button]:min-h-11">
												{#if visit.arrivalWindow}<p class="text-muted-foreground w-full text-xs">
														{workspace.t('ui.ws.spitex.window', {
															window: visit.arrivalWindow.from + '–' + visit.arrivalWindow.to,
														})}
													</p>{/if}
												{#if visit.durationOnly && !visit.assigneeId}
													{#if selectable(visit) && date >= today()}
														<Button size="sm" variant="outline" onclick={() => (flexible = visit)}>
															{workspace.t('ui.ws.tour.plan')}
														</Button>
													{/if}
												{:else if visit.status !== 'done' && !visit.billedInvoiceId}
													<Button size="sm" variant="outline" onclick={() => editor.show(visit)}>
														{workspace.t('ui.ws.weekplan.single')}
													</Button>
													{#if series && need}
														<Button
															size="sm"
															variant="outline"
															onclick={() => (editing = { series, visit, assign: false })}
														>
															{workspace.t('ui.ws.weekplan.modify')}
														</Button>
														<Button
															size="sm"
															variant="ghost"
															onclick={() => (editing = { series, visit, assign: true })}
														>
															{workspace.t('ui.ws.weekplan.repeat_assign')}
														</Button>
													{:else if canPlanNeed(status)}
														<Button
															size="sm"
															variant="ghost"
															onclick={() => (creating = { date: addDays(date, 7), seed: visit })}
														>
															{workspace.t('ui.ws.weekplan.follow')}
														</Button>
													{/if}
												{/if}
											</div>
										{/if}
									</div>
								{/each}
							</section>
						{/each}
						{#if data.needs.length}
							<details class="mt-3">
								<summary class="cursor-pointer py-2 font-medium">{workspace.t('ui.ws.spitex.continue_need')}</summary>
								<VisitNeeds {partyId} needs={data.needs} {status} />
							</details>
						{/if}
					{/if}
				{/snippet}
			</AsyncView>
		</div>
		<!-- The editor must belong to this sheet's dialog stack, above its backdrop. -->
		<AppointmentSheet
			bind:this={editor}
			bind:selectedId={tools.tour.selection.selectedId}
			contacts={plan?.clients ?? []}
			people={staff}
			appointments={plan?.visits ?? []}
		/>
	</Sheet.Content>
</Sheet.Root>
