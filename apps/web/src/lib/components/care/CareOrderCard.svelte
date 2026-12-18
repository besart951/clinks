<script lang="ts">
	import { onMount } from 'svelte';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { addDays, daysBetween, today } from '@clinks/domain/dates';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { CareOrders, klvCategoryLabels, type CareOrderInput } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import CareOrderForm from './CareOrderForm.svelte';

	/** The client's physician's order in force, with its monthly minutes, and its editor for planners. */
	let { partyId }: { partyId: PartyId } = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	const model = new CareOrders(workspace, partyId);
	const order = $derived(model.current);
	const left = $derived(order ? daysBetween(today(), order.validUntil) : null);
	let editing = $state(false);
	onMount(() => model.resource.connect());

	async function save(input: CareOrderInput) {
		await model.save(order, input);
		editing = false;
	}
</script>

<AccordionSection
	section={{
		id: 'client.order',
		title: workspace.t('ui.ws.care.order_title'),
		icon: ClipboardList,
		add:
			model.canWrite && !order
				? { label: workspace.t('ui.ws.care.order_new'), onadd: () => (editing = true) }
				: undefined,
	}}
>
	{#if order}
		<div class="grid gap-1 text-[13px]">
			<p class="flex flex-wrap items-center gap-2">
				<span class="font-medium">{order.doctor}</span>
				{#if left !== null && left < 0}
					<StatusBadge tone="danger" label={workspace.t('ui.ws.care.order_expired')} />
				{:else if left !== null && left <= 30}
					<StatusBadge
						tone="warning"
						label={workspace.t('ui.ws.care.order_expires', { date: workspace.i18n.date(order.validUntil) })}
					/>
				{/if}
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
					<span class="min-w-0">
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
			<Button variant="ghost" size="sm" class="justify-self-start" onclick={() => (editing = true)}>
				<Pencil class="size-4" />{workspace.t('ui.ws.care.order_edit')}
			</Button>
		{/if}
	{:else}
		<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.care.order_none')}</p>
	{/if}
</AccordionSection>

<Sheet.Root bind:open={editing}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-lg">
		<Sheet.Header class="border-b">
			<Sheet.Title>{workspace.t(order ? 'ui.ws.care.order_edit' : 'ui.ws.care.order_new')}</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.care.order_text')}</Sheet.Description>
		</Sheet.Header>
		<div class="overflow-y-auto px-4 pb-6">
			{#if editing}
				<CareOrderForm
					initial={order ?? {
						doctor: '',
						diagnoses: '',
						validFrom: today(),
						validUntil: addDays(today(), 89),
						assessedOn: null,
						items: [],
					}}
					onsave={save}
				/>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>
