<script lang="ts">
	import { visitCount } from '#lib/features/spitex/load';
	import { onMount } from 'svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import CalendarX from '@lucide/svelte/icons/calendar-x-2';
	import Phone from '@lucide/svelte/icons/phone';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import CalendarToolbar from '#lib/components/calendar/CalendarToolbar.svelte';
	import { MyVisitsModel } from '#lib/features/spitex/my-visits.svelte';
	import ReportDialog from '#lib/components/spitex/ReportDialog.svelte';
	import Printer from '@lucide/svelte/icons/printer';
	import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import VisitSheet, { type VisitSheetTarget } from '#lib/components/care/VisitSheet.svelte';
	import type { Appointment } from '@clinks/domain/types';
	import { Button } from '@clinks/ui/components/ui/button';
	import { partyVisitLabel } from '@clinks/domain/party';
	import { headingOf } from '#lib/features/calendar/appointment-heading';
	import { formatAddress } from '@clinks/domain/address';
	import { isoWeek, minutesBetween, today } from '@clinks/domain/dates';
	import { page } from '$app/state';
	import { routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	// A notification links to its week.
	const linked = routeQuery(page.url).get('week');
	let reporting = $state(false);
	let recording = $state<VisitSheetTarget | null>(null);
	let recordOpen = $state(false);
	// Services are recorded once the visit has begun.
	const recordable = (visit: Appointment) =>
		visit.status !== 'cancelled' && !!visit.partyId && Date.parse(visit.start) <= Date.now();
	function record(visit: Appointment, client: string, view: VisitSheetTarget['view']) {
		recording = { visit, client, view };
		recordOpen = true;
	}
	const model = new MyVisitsModel(workspace, linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : undefined);
	const week = $derived(isoWeek(model.week));
	onMount(() => model.resource.connect());
</script>

<svelte:head><title>{workspace.t('ui.ws.visits.title')} · CLinks</title></svelte:head>

<ModuleGate module="spitex" permission="spitex.own.read">
	<PageHeader title={workspace.t('ui.ws.visits.title')} description={workspace.t('ui.ws.visits.text')}>
		{#snippet actions()}
			<Button variant="outline" onclick={() => (reporting = true)}>
				<Printer class="size-4" /><span class="max-sm:sr-only">{workspace.t('ui.ws.spitex.print_plan')}</span>
			</Button>
		{/snippet}
	</PageHeader>

	<CalendarToolbar period={model.period} />

	<AsyncView resource={model.resource} skeleton="detail">
		{#if !model.released}
			<EmptyState
				icon={CalendarClock}
				title={workspace.t('ui.ws.visits.pending_title', { week })}
				description={workspace.t('ui.ws.visits.pending_text')}
			/>
		{:else if model.days.length === 0}
			<EmptyState icon={CalendarX} title={workspace.t('ui.ws.visits.none_title')} />
		{:else}
			<div class="max-w-2xl space-y-6">
				{#each model.days as day (day.date)}
					<section aria-labelledby="day-{day.date}">
						<h3
							id="day-{day.date}"
							class="mb-2 flex items-baseline gap-2 text-sm font-semibold capitalize {day.date === today()
								? 'text-primary'
								: ''}"
						>
							{workspace.i18n.format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
							{#if day.date === today()}<span class="text-xs font-medium normal-case">
									{workspace.t('ui.ws.calendar.today')}
								</span>{/if}
							<span class="text-muted-foreground ms-auto text-xs font-normal normal-case">
								{visitCount(workspace, day.visits.length)}
							</span>
						</h3>
						<ul class="space-y-2">
							{#each day.visits as visit (visit.id)}
								{@const client = model.client(visit)}
								{@const heading = headingOf(workspace, visit, client?.displayName)}
								{@const address = client ? formatAddress(client.address) : visit.location}
								{@const change = model.change(visit)}
								{@const cancelled = visit.status === 'cancelled'}
								<li
									class="bg-card grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 rounded-xl border p-3 {cancelled
										? 'opacity-60'
										: ''}"
								>
									<div class="text-sm leading-tight tabular-nums">
										<b class="block font-semibold {cancelled ? 'line-through' : ''}">
											{workspace.i18n.time(visit.start)}
										</b>
										<span class="text-muted-foreground block">{workspace.i18n.time(visit.end)}</span>
										<span class="text-muted-foreground mt-1 block text-xs">
											{minutesBetween(visit.start, visit.end)} min
										</span>
									</div>
									<div class="min-w-0 space-y-1 text-sm">
										<p class="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
											<span class={cancelled ? 'line-through' : ''}>{heading.name}</span>
											{#if cancelled}
												<span class="bg-muted rounded px-1.5 py-0.5 text-xs font-medium">
													{workspace.t('ui.ws.visits.cancelled')}
												</span>
											{:else if change}
												<span
													class="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300"
												>
													{workspace.t(`ui.ws.visits.${change}`)}
												</span>
											{/if}
										</p>
										<p class="text-muted-foreground">
											{[
												heading.detail,
												visit.arrivalWindow &&
													workspace.t('ui.ws.spitex.window', {
														window: `${visit.arrivalWindow.from}–${visit.arrivalWindow.to}`,
													}),
											]
												.filter(Boolean)
												.join(' · ')}
										</p>
										{#if address}
											<p class="flex items-center gap-1">
												<span class="min-w-0">{address}</span>
												<MapLink place={address} class="touch-target" />
											</p>
										{/if}
										{#if client?.phone}
											<p>
												<a
													class="touch-target inline-flex items-center gap-1.5 hover:underline"
													href="tel:{client.phone}"
												>
													<Phone class="text-muted-foreground size-3.5" />{client.phone}
												</a>
											</p>
										{/if}
										{#each model.careContacts(visit) as care (care.id)}
											<p class="flex flex-wrap items-center gap-x-1.5">
												<span class="text-muted-foreground">
													{workspace.t(care.kind === 'gp' ? 'ui.ws.link.gp' : 'ui.ws.link.emergency')}:
												</span>
												<span>{care.name}</span>
												{#if care.phone}<a
														class="touch-target inline-flex items-center gap-1.5 hover:underline"
														href="tel:{care.phone}"
														aria-label={workspace.t('ui.ws.link.call', { name: care.name, phone: care.phone })}
													>
														<Phone class="text-muted-foreground size-3.5" />{care.phone}
													</a>{/if}
											</p>
										{/each}
										{#if visit.notes}<p class="bg-muted rounded-md px-2 py-1.5 whitespace-pre-wrap">
												{visit.notes}
											</p>{/if}
										{#if recordable(visit)}
											{@const label = partyVisitLabel(visit, client?.displayName)}
											<div class="mt-1 flex flex-wrap gap-2">
												<Button
													variant="outline"
													size="sm"
													class="touch-target"
													onclick={() => record(visit, label, 'services')}
												>
													<ClipboardCheck class="size-4" />{workspace.t('ui.ws.care.record')}
												</Button>
												<Button
													variant="outline"
													size="sm"
													class="touch-target"
													onclick={() => record(visit, label, 'care')}
												>
													<HeartPulse class="size-4" />{workspace.t('ui.ws.record.vital_record')}
												</Button>
											</div>
										{/if}
									</div>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		{/if}
	</AsyncView>
</ModuleGate>

<ReportDialog bind:open={reporting} anchor={model.period.anchor} own />
<VisitSheet bind:open={recordOpen} target={recording} />

<style>
	/* A fingertip needs 44px; with a mouse the controls stay compact. */
	@media (pointer: coarse) {
		:global(.touch-target) {
			min-block-size: 44px;
			min-inline-size: 44px;
		}
	}
</style>
