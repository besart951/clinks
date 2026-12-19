<script lang="ts">
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import { proposeRenewal, successor, conflictIn } from '#lib/features/care/order-draft';
	import { onMount } from 'svelte';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { addDays } from '@clinks/domain/dates';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import CareOrderStatus from './CareOrderStatus.svelte';
	import type { CareOrder } from '@clinks/domain/care-services';
	import { CareOrders, klvCategoryLabels, type CareOrderInput } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import CareOrderForm from './CareOrderForm.svelte';

	/** The client's physician's order in force, with its monthly minutes, and its editor for planners. */
	let { partyId }: { partyId: PartyId } = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	const model = new CareOrders(workspace, partyId);
	const order = $derived(model.current.order);
	const initialSync = $derived(workspace.sync && !workspace.sync.lastSyncedAt);
	let editing = $state(false);
	let renewal = $state.raw<CareOrder | null>(null);
	const orders = $derived(model.resource.data?.orders ?? []);
	const next = $derived(order ? successor(orders, order) : null);
	const continuous = $derived(order && next && next.validFrom <= addDays(order.validUntil, 1));
	let target = $state.raw<CareOrder | null>(null);
	onMount(() => model.connect());

	let opening: { time: number; x: number; y: number } | null = null;

	// A double click can hit the backdrop after its first click has already opened the sheet.
	function outside(event: PointerEvent) {
		if (
			opening &&
			event.timeStamp >= opening.time &&
			event.timeStamp - opening.time < 500 &&
			Math.hypot(event.clientX - opening.x, event.clientY - opening.y) <= 6
		)
			event.preventDefault();
		opening = null;
	}
	function edit(current: CareOrder | null, source: CareOrder | null = null, event?: MouseEvent) {
		if (editing) return;
		opening = event?.detail ? { time: event.timeStamp, x: event.clientX, y: event.clientY } : null;
		renewal = source;
		target = current;
		editing = true;
	}

	async function save(input: CareOrderInput) {
		if (renewal) {
			const latest = orders.find((o) => o.id === renewal?.id);
			if (
				!latest ||
				latest.revision !== renewal.revision ||
				input.validFrom <= latest.validUntil ||
				conflictIn(orders, input.validFrom, input.validUntil)
			)
				throw new Error(workspace.t('ui.ws.care.follow_up_old'));
		}
		await model.save(target, input);
		editing = false;
	}
</script>

{#snippet positions(order: CareOrder)}
	<ul class="divide-y border-y text-[13px]">
		{#each order.items as item (item.id)}
			<li class="flex items-baseline justify-between gap-3 py-1.5">
				<span class="min-w-0 wrap-anywhere">
					{item.activity}
					<span class="text-muted-foreground block text-xs">{workspace.t(klvCategoryLabels[item.category])}</span>
				</span>
				<span class="shrink-0 tabular-nums">
					{workspace.t('ui.ws.care.order_minutes_month', { minutes: item.minutesPerMonth })}
				</span>
			</li>
		{/each}
	</ul>
{/snippet}

<AccordionSection
	section={{
		id: 'client.order',
		title: workspace.t('ui.ws.care.order_title'),
		icon: ClipboardList,
		add:
			model.canWrite &&
			!initialSync &&
			model.resource.status === 'ready' &&
			(!order || model.current.kind === 'expired')
				? { label: workspace.t('ui.ws.care.order_new'), onadd: () => edit(null) }
				: undefined,
	}}
>
	{#if model.resource.status === 'loading'}
		<div class="h-10" aria-busy="true"></div>
	{:else if model.resource.status !== 'ready'}
		<p class="text-muted-foreground text-[13px]" role="status">{model.resource.error}</p>
	{:else if initialSync && !order}
		<p class="text-muted-foreground text-[13px]" role="status" aria-busy={!workspace.network.offline}>
			{workspace.t(workspace.network.offline ? 'ui.ws.sync.unavailable' : 'ui.ws.sync.initial')}
		</p>
	{:else if order}
		<div class="grid min-w-0 gap-1 text-[13px] wrap-anywhere">
			<p class="flex flex-wrap items-center gap-2">
				<span class="font-medium">{order.doctor}</span>
				<CareOrderStatus status={model.current} />
			</p>
			<p class="text-muted-foreground">
				{workspace.t('ui.ws.care.order_valid', {
					from: workspace.i18n.date(order.validFrom),
					until: workspace.i18n.date(order.validUntil),
				})}
			</p>
			{#if order.diagnoses}<p class="text-muted-foreground">{order.diagnoses}</p>{/if}
		</div>
		{@render positions(order)}
		{#if next && !initialSync}
			<details class="min-w-0 text-[13px] wrap-anywhere">
				<summary
					class="cursor-pointer rounded-md py-1.5 tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
				>
					<span class="font-medium">
						{workspace.t('ui.ws.care.follow_up_saved', {
							from: workspace.i18n.date(next.validFrom),
							until: workspace.i18n.date(next.validUntil),
						})}
					</span>
				</summary>
				<p class="mb-1 text-muted-foreground">{next.doctor}</p>
				{@render positions(next)}
			</details>
		{/if}
		{#if model.canWrite}
			<div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
				<Button variant="ghost" size="sm" class="justify-self-start" onclick={() => edit(order)}>
					<Pencil class="size-4" />{workspace.t('ui.ws.care.order_edit')}
				</Button>
				{#if !initialSync && !continuous}
					<Button variant="outline" size="sm" onclick={(event) => edit(null, order, event)}>
						<CalendarPlus class="size-4" />{workspace.t('ui.ws.care.follow_up')}
					</Button>
				{/if}
			</div>
		{/if}
	{:else}
		<CareOrderStatus status={model.current} />
	{/if}
</AccordionSection>

<Sheet.Root bind:open={editing}>
	<Sheet.Content
		onInteractOutside={outside}
		closeLabel={workspace.t('ui.ws.close')}
		class="w-full data-[side=right]:sm:max-w-lg"
	>
		<Sheet.Header class="border-b">
			<Sheet.Title>
				{workspace.t(
					renewal ? 'ui.ws.care.follow_up_title' : target ? 'ui.ws.care.order_edit' : 'ui.ws.care.order_new',
				)}
			</Sheet.Title>
			<Sheet.Description>
				{workspace.t(renewal ? 'ui.ws.care.follow_up_review' : 'ui.ws.care.order_text')}
			</Sheet.Description>
			{#if renewal}
				<p class="text-[13px] tabular-nums">
					{workspace.t('ui.ws.care.follow_up_source', { date: workspace.i18n.date(renewal.validUntil) })}
				</p>
				{#if next}<p class="text-[13px] font-medium text-amber-800 dark:text-amber-300">
						{workspace.t('ui.ws.care.follow_up_successor', { date: workspace.i18n.date(next.validFrom) })}
					</p>{/if}
			{/if}
		</Sheet.Header>
		<div class="overflow-y-auto px-4 pb-6">
			{#if editing && model.canWrite}
				<CareOrderForm
					renewal={renewal ? { source: renewal, orders } : undefined}
					initial={renewal
						? proposeRenewal(renewal)
						: (target ?? {
								doctor: '',
								diagnoses: '',
								validFrom: model.day.value,
								validUntil: addDays(model.day.value, 89),
								assessedOn: null,
								items: [],
							})}
					onsave={save}
				/>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
