<script lang="ts">
	import { onMount } from 'svelte';
	import Lock from '@lucide/svelte/icons/lock';
	import { klvCategories, isKlvCategory, type KlvCategory } from '@clinks/domain/care-services';
	import type { Appointment } from '@clinks/domain/appointments';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { klvCategoryLabels } from '#lib/features/care/care-data';
	import { VisitServices, type ChecklistLine } from '#lib/features/care/visit-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MinuteStepper from './MinuteStepper.svelte';
	import OutsideServiceForm from './OutsideServiceForm.svelte';

	/** The checklist of one visit: the order's items, what was done beyond them, and what is billed. */
	let { visit, initialCategory }: { visit: Appointment; initialCategory?: KlvCategory } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	// The sheet re-creates the panel per visit.
	// svelte-ignore state_referenced_locally
	const model = new VisitServices(workspace, visit);
	const fromOrder = $derived(model.lines.filter((line) => !line.outsideOrder));
	const outside = $derived(model.lines.filter((line) => line.outsideOrder));
	onMount(() => model.resource.connect());

	function category(value: KlvCategory) {
		return workspace.t(klvCategoryLabels[value]);
	}
	function add(input: { category: string; activity: string }) {
		if (isKlvCategory(input.category)) return model.addOutside(input.category, input.activity, 10);
	}
</script>

{#snippet line(entry: ChecklistLine)}
	<li class="flex items-center gap-3 py-2.5">
		<label class="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
			<Checkbox
				checked={!!entry.service}
				disabled={model.locked || model.busy}
				onCheckedChange={() => model.toggle(entry)}
			/>
			<span class="min-w-0">
				<span class="block text-sm font-medium">{entry.activity}</span>
				<span class="text-muted-foreground block text-xs">{category(entry.category)}</span>
			</span>
		</label>
		{#if entry.service}
			<MinuteStepper
				stepper={{
					minutes: entry.service.minutes,
					label: workspace.t('ui.ws.care.minutes_of', { activity: entry.activity }),
					disabled: model.locked || model.busy,
				}}
				onchange={(minutes) => model.setMinutes(entry, minutes)}
			/>
		{/if}
	</li>
{/snippet}

<AsyncView resource={model.resource} skeleton="list">
	<div class="@container grid content-start gap-6">
		{#if model.locked}
			<p class="bg-muted flex items-start gap-2 rounded-lg border p-3 text-sm" role="status">
				<Lock class="text-muted-foreground mt-0.5 size-4 shrink-0" />{workspace.t('ui.ws.care.locked')}
			</p>
		{/if}
		<section aria-labelledby="{uid}-ordered">
			<h3 id="{uid}-ordered" class="text-muted-foreground mb-1 text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.care.as_ordered')}
			</h3>
			{#if fromOrder.length}
				<ul class="divide-y border-y">
					{#each fromOrder as entry (entry.key)}{@render line(entry)}{/each}
				</ul>
			{:else}
				<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.care.no_order')}</p>
			{/if}
		</section>
		<section aria-labelledby="{uid}-outside">
			<h3 id="{uid}-outside" class="text-muted-foreground mb-1 text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.care.outside')}
			</h3>
			{#if outside.length}
				<ul class="divide-y border-y">
					{#each outside as entry (entry.key)}{@render line(entry)}{/each}
				</ul>
			{/if}
			{#if !model.locked}<OutsideServiceForm {initialCategory} disabled={model.busy} onadd={add} />{/if}
		</section>
		{#if model.error}<p class="text-destructive text-sm" role="alert">{model.error}</p>{/if}
		<section aria-labelledby="{uid}-billed" class="bg-muted/50 rounded-lg border px-4 py-3">
			<h3 id="{uid}-billed" class="text-sm font-medium">{workspace.t('ui.ws.care.billed')}</h3>
			<dl class="mt-2 grid grid-cols-3 gap-3">
				{#each klvCategories as key (key)}
					<div>
						<dt class="text-muted-foreground text-xs">{key.toUpperCase()}</dt>
						<dd class="text-sm font-semibold tabular-nums">{model.billed[key]} min</dd>
					</div>
				{/each}
			</dl>
			<p class="text-muted-foreground mt-2 text-xs">{workspace.t('ui.ws.care.billed_hint')}</p>
		</section>
	</div>
</AsyncView>
