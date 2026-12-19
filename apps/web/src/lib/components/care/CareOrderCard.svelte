<script lang="ts">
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
	let target = $state.raw<CareOrder | null>(null);
	onMount(() => model.connect());

	function edit(current: CareOrder | null) {
		target = current;
		editing = true;
	}

	async function save(input: CareOrderInput) {
		await model.save(target, input);
		editing = false;
	}
</script>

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
		{#if model.canWrite}
			<Button variant="ghost" size="sm" class="justify-self-start" onclick={() => edit(order)}>
				<Pencil class="size-4" />{workspace.t('ui.ws.care.order_edit')}
			</Button>
		{/if}
	{:else}
		<CareOrderStatus status={model.current} />
	{/if}
</AccordionSection>

<Sheet.Root bind:open={editing}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-lg">
		<Sheet.Header class="border-b">
			<Sheet.Title>{workspace.t(target ? 'ui.ws.care.order_edit' : 'ui.ws.care.order_new')}</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.care.order_text')}</Sheet.Description>
		</Sheet.Header>
		<div class="overflow-y-auto px-4 pb-6">
			{#if editing}
				<CareOrderForm
					initial={target ?? {
						doctor: '',
						diagnoses: '',
						validFrom: model.day.value,
						validUntil: addDays(model.day.value, 89),
						assessedOn: null,
						items: [],
					}}
					onsave={save}
				/>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
