<script lang="ts">
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { onMount } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Button } from '@clinks/ui/components/ui/button';
	import { addDays, addMonths } from '@clinks/domain/dates';
	import type { PartyId, AppointmentId } from '@clinks/domain/ids';
	import { billingPeriod, billingResource, type reviewVisits } from '#lib/features/finance/unbilled-visits';
	import { appointmentPath } from '#lib/features/calendar/appointment-heading';
	import { visitCount } from '#lib/features/spitex/load';
	import { href } from '#lib/navigation';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { partyId, month, accept }: { partyId: PartyId; month: string | null; accept: (ids: AppointmentId[]) => void } =
		$props();
	const workspace = useWorkspace();
	const uid = $props.id();
	// svelte-ignore state_referenced_locally
	const resource = billingResource(workspace, partyId);
	onMount(() => resource.connect());
	// svelte-ignore state_referenced_locally
	const start = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month + '-01' : '';
	let from = $state(start);
	let to = $state(start ? addDays(addMonths(start, 1), -1) : '');
	const selected = new SvelteSet<AppointmentId>();
	const period = $derived(billingPeriod(resource.data?.rows ?? [], from, to));
	const picked = $derived(period.ready.filter((r) => selected.has(r.visit.id)));
	const write = $derived(workspace.session.can('finance.write'));
	function toggle(id: AppointmentId, on: boolean) {
		if (on) selected.add(id);
		else selected.delete(id);
	}
</script>

{#snippet group(heading: string, rows: ReturnType<typeof reviewVisits>)}
	<section class="grid gap-2">
		<h2 class={rows === period.ready ? 'sr-only' : 'text-sm font-semibold'}>
			{heading} · {visitCount(workspace, rows.length)}
		</h2>
		<ul class="bg-card divide-y rounded-xl border">
			{#each rows as row (row.visit.id)}
				{@const id = uid + '-' + row.visit.id}
				<li class="grid min-w-0 gap-x-4 gap-y-1 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
					<div class="flex min-w-0 items-start gap-3">
						{#if write && row.state === 'ready'}
							<Checkbox
								{id}
								class="touch-check mt-1 max-md:mt-3 shrink-0 pointer-coarse:size-5"
								checked={selected.has(row.visit.id)}
								onCheckedChange={(on) => toggle(row.visit.id, on === true)}
							/>
						{/if}
						<div class="min-w-0 wrap-anywhere">
							{#if write && row.state === 'ready'}
								<label for={id} class="grid min-h-11 cursor-pointer font-medium">
									{workspace.i18n.date(row.day)} · {row.visit.title}
									<span class="text-muted-foreground text-xs font-normal">
										{workspace.t(row.closed ? 'ui.ws.visit_billing.closed' : 'ui.ws.visit_billing.open')}
									</span>
								</label>
							{:else}
								<a
									class="touch-target text-primary block py-1 max-md:content-center font-medium hover:underline"
									href={href(appointmentPath(row.visit))}
								>
									{workspace.i18n.date(row.day)} · {row.visit.title}
								</a>
								<p class="text-muted-foreground text-xs">
									{workspace.t(row.closed ? 'ui.ws.visit_billing.closed' : 'ui.ws.visit_billing.open')}
								</p>
							{/if}
							{#each row.positions as service (service.id)}
								<p class="text-muted-foreground mt-1 text-xs">
									{service.activity} · {workspace.t('ui.ws.visit_billing.minutes', { minutes: service.minutes })}
								</p>
							{/each}
						</div>
					</div>
					<div class="grid justify-items-end gap-1 tabular-nums">
						{#if row.invoice}
							<a
								class="touch-target text-primary py-2 max-md:inline-flex max-md:items-center hover:underline"
								href={href('/finance/invoices/' + row.invoice.id)}
							>
								{workspace.t(`ui.ws.invoice.status.${row.invoice.status}`)}
								{row.invoice.number}
							</a>
						{:else if row.state === 'ready'}
							<span class="font-medium">{workspace.t('ui.ws.visit_billing.minutes', { minutes: row.minutes })}</span>
							<span class="text-muted-foreground text-xs">
								{workspace.t('ui.ws.visit_billing.estimate', { amount: workspace.i18n.money(row.estimate) })}
							</span>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

<AsyncView {resource}>
	{#snippet children(data)}
		<div class="mx-auto grid w-full max-w-4xl gap-5 pb-6">
			<header class="flex items-center gap-2 max-md:[&>.toggletip]:size-11">
				<h1 class="min-w-0 text-xl font-semibold wrap-anywhere">
					{data.name || workspace.t('ui.ws.spitex.report.col.client')} · {workspace.t('ui.ws.visit_billing.review')}
				</h1>
				<Toggletip label={workspace.t('ui.ws.visit_billing.about')}>
					{workspace.t('ui.ws.visit_billing.explain')}
				</Toggletip>
			</header>
			<search class="grid grid-cols-2 date-pair gap-3 sm:max-w-sm">
				<div class="grid min-w-0 gap-1">
					<label for={uid + '-from'} class="text-sm">{workspace.t('ui.ws.time.from')}</label>
					<Input id={uid + '-from'} type="date" bind:value={from} onchange={() => selected.clear()} />
				</div>
				<div class="grid min-w-0 gap-1">
					<label for={uid + '-to'} class="text-sm">{workspace.t('ui.ws.time.to')}</label>
					<Input id={uid + '-to'} type="date" bind:value={to} onchange={() => selected.clear()} />
				</div>
			</search>
			{#if from && to && from > to}
				<p role="alert" class="text-destructive">{workspace.t('ui.ws.invoice.service_invalid')}</p>
			{:else}
				<p role="status" class="bg-muted rounded-lg px-3 py-2 text-sm font-medium tabular-nums">
					{workspace.t('ui.ws.visit_billing.total', {
						count: visitCount(workspace, period.ready.length),
						minutes: period.minutes,
					})}
				</p>
				{#if period.ready.length}{@render group(workspace.t('ui.ws.visit_billing.ready'), period.ready)}{/if}
				{#if period.missing.length}{@render group(workspace.t('ui.ws.visit_billing.missing'), period.missing)}{/if}
				{#if period.linked.length}{@render group(workspace.t('ui.ws.visit_billing.linked'), period.linked)}{/if}
			{/if}
			<footer
				{@attach actionBar}
				class="sticky bottom-(--mobile-nav-height) z-10 md:bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3"
			>
				<Button variant="outline" href={href('/dashboard')}>{workspace.t('ui.ws.cancel')}</Button>
				{#if write}
					<Button disabled={!picked.length} onclick={() => accept(picked.map((r) => r.visit.id))}>
						{workspace.t('ui.ws.visit_billing.take', { count: picked.length })}
					</Button>
				{/if}
			</footer>
		</div>
	{/snippet}
</AsyncView>
