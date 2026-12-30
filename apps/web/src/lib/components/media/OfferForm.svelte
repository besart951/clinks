<script lang="ts">
	import Tag from '@lucide/svelte/icons/tag';
	import ListVideo from '@lucide/svelte/icons/list-video';

	import { untrack } from 'svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import type { OfferView } from '@clinks/contracts/media-offers';
	import { offerDraft, parseOffer, type OfferOptions } from '#lib/features/media/offer-draft';
	import type { OfferManagerModel } from '#lib/features/media/offer-manager.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '#lib/components/common/Choice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		data,
		value,
		editor,
	}: { data: OfferOptions; value: OfferView | null; editor: Pick<OfferManagerModel, 'busy' | 'save' | 'cancel'> } =
		$props();
	const workspace = useWorkspace();
	const busy = $derived(editor.busy);
	let form = $state(untrack(() => offerDraft(data, value))),
		error = $state('');
	const choices = $derived([
		...data.choices,
		...(value?.items ?? []).filter((i) => !data.choices.some((c) => c.id === i.id)),
	]);
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = '';
		const parsed = parseOffer(form, choices);
		if (!parsed.success) {
			error = workspace.t('error.validation');
			return;
		}
		await editor.save(parsed.data);
	}
	const billingLabels = {
		day: { model: 'ui.ws.offers.model_day', units: 'ui.ws.offers.units_day' },
		month: { model: 'ui.ws.offers.model_month', units: 'ui.ws.offers.units_month' },
		year: { model: 'ui.ws.offers.model_year', units: 'ui.ws.offers.units_year' },
	} as const;
	const intervals = ['day', 'month', 'year'] as const;
</script>

<form method="post" onsubmit={submit} class="min-w-0 max-w-2xl space-y-3">
	<fieldset disabled={busy} class="grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border bg-card p-3 sm:p-4">
		<legend class="float-start flex w-full items-center gap-2 border-b pb-3 text-sm font-semibold">
			<Tag class="size-4 text-muted-foreground" aria-hidden="true" />{workspace.t('ui.ws.offers.details')}
		</legend>
		<label class="grid gap-1.5 text-sm font-medium">
			{workspace.t('ui.ws.offers.name')}<Input name="title" required maxlength={160} bind:value={form.title} />
		</label>
		<label class="grid gap-1.5 text-sm font-medium">
			{workspace.t('ui.ws.offers.seller')}<Choice
				field={{ label: workspace.t('ui.ws.offers.seller') }}
				bind:value={form.merchantId}
				options={data.merchants.map((seller) => ({ value: seller.id, label: seller.seller }))}
			/>
		</label>
		<div class="grid gap-3 sm:grid-cols-3">
			<label class="grid gap-1.5 text-sm font-medium">
				{workspace.t('ui.ws.offers.price')}<Input
					name="price"
					type="number"
					min="0.50"
					max="999999.99"
					step=".01"
					required
					bind:value={form.price}
				/>
			</label>
			<label class="grid gap-1.5 text-sm font-medium">
				{workspace.t('ui.ws.offers.model')}<Choice
					field={{ label: workspace.t('ui.ws.offers.model') }}
					value={form.unit}
					options={intervals.map((unit) => ({ value: unit, label: workspace.t(billingLabels[unit].model) }))}
					onchange={(value) => (form.unit = intervals.find((unit) => unit === value) ?? form.unit)}
				/>
			</label>
			<label class="grid gap-1.5 text-sm font-medium">
				{workspace.t(billingLabels[form.unit].units)}<Input
					name="units"
					type="number"
					min="1"
					max={{ day: 3660, month: 36, year: 3 }[form.unit]}
					required
					bind:value={form.units}
				/>
			</label>
		</div>
		<label class="grid gap-1.5 text-sm font-medium">
			{workspace.t('ui.ws.offers.terms')}<Textarea
				rows={3}
				name="terms"
				maxlength={5000}
				required
				bind:value={form.terms}
			/>
		</label>
		<details open={!!(form.from || form.until)}>
			<summary class="cursor-pointer py-3 text-sm font-medium">
				{workspace.t('ui.ws.offers.window')}
			</summary>
			<div class="mt-2 grid gap-3 sm:grid-cols-2">
				<label class="grid gap-1.5 text-sm font-medium">
					{workspace.t('ui.ws.offers.from')}<Input name="startsAt" type="datetime-local" bind:value={form.from} />
				</label>
				<label class="grid gap-1.5 text-sm font-medium">
					{workspace.t('ui.ws.offers.until')}<Input name="endsAt" type="datetime-local" bind:value={form.until} />
				</label>
			</div>
		</details>
	</fieldset>
	<fieldset disabled={busy} class="grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border bg-card p-3 sm:p-4">
		<legend class="float-start flex w-full items-center gap-2 border-b pb-3 text-sm font-semibold">
			<ListVideo aria-hidden="true" class="size-4 text-muted-foreground" />{workspace.t('ui.ws.offers.content')}
		</legend>
		<SearchPicker
			value=""
			field={{ label: workspace.t('ui.ws.offers.content'), placeholder: workspace.t('ui.ws.offers.content') }}
			source={{
				options: choices.filter((i) => !form.selected.includes(i.id)).map((i) => ({ value: i.id, label: i.title })),
			}}
			onchange={(id) => {
				form.selected = [...form.selected, id];
			}}
		/>
		{#each choices.filter((i) => form.selected.includes(i.id)) as item (item.id)}<label
				class="flex min-h-11 items-center gap-2"
			>
				<Checkbox
					checked
					onCheckedChange={(on) => {
						if (!on) form.selected = form.selected.filter((id) => id !== item.id);
					}}
				/><span class="break-words">
					{item.title}
				</span>
			</label>{/each}
	</fieldset>
	{#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
	<div
		class="flex flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal"
	>
		<Button type="submit" disabled={busy}>{workspace.t('ui.ws.offers.save')}</Button><Button
			type="button"
			variant="outline"
			disabled={busy}
			onclick={() => editor.cancel()}
		>
			{workspace.t('ui.ws.offers.cancel')}
		</Button>
	</div>
</form>
