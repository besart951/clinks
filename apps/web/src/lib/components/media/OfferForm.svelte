<script lang="ts">
	import { untrack } from 'svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import type { OfferManagement, OfferView, OfferWrite } from '@clinks/contracts/media-offers';
	import { offerWrite } from '@clinks/contracts/media-offers';
	import { newId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		data,
		value,
		busy,
		save,
		cancel,
	}: {
		data: OfferManagement;
		value: OfferView | null;
		busy: boolean;
		save: (input: OfferWrite) => Promise<void>;
		cancel: () => void;
	} = $props();
	const w = useWorkspace();
	function local(value?: string | null) {
		if (!value) return '';
		const d = new Date(value);
		return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
	}
	function initial(row: OfferView | null) {
		return {
			title: row?.title ?? '',
			terms: row?.terms ?? '',
			merchantId: row?.merchantId ?? data.merchants[0]?.id ?? '',
			price: row ? row.amountRappen / 100 : undefined,
			unit: row?.unit ?? 'day',
			units: row?.units ?? 1,
			from: local(row?.startsAt),
			until: local(row?.endsAt),
			selected: row?.items.map((i) => i.id) ?? [],
		};
	}
	let form = $state(untrack(() => initial(value))),
		error = $state('');
	const choices = $derived([
		...data.choices,
		...(value?.items ?? []).filter((i) => !data.choices.some((c) => c.id === i.id)),
	]);
	const id = untrack(() => value?.id ?? newId<string>()),
		versionId = newId<string>();
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		const parsed = offerWrite.safeParse({
			id,
			versionId,
			revision: value?.revision ?? 0,
			title: form.title,
			terms: form.terms,
			merchantId: form.merchantId,
			amountRappen: Math.round((form.price ?? 0) * 100),
			unit: form.unit,
			units: form.units,
			startsAt: form.from ? new Date(form.from).toISOString() : null,
			endsAt: form.until ? new Date(form.until).toISOString() : null,
			items: choices.filter((i) => form.selected.includes(i.id)).map(({ id, kind }) => ({ id, kind })),
		});
		if (!parsed.success) {
			error = w.t('error.validation');
			return;
		}
		await save(parsed.data);
	}
	const billingLabels = {
		day: { model: 'ui.ws.offers.model_day', units: 'ui.ws.offers.units_day' },
		month: { model: 'ui.ws.offers.model_month', units: 'ui.ws.offers.units_month' },
		year: { model: 'ui.ws.offers.model_year', units: 'ui.ws.offers.units_year' },
	} as const;
	const intervals = ['day', 'month', 'year'] as const;
	const control = 'w-full min-w-0 rounded-md border bg-background px-3 py-2';
</script>

<form method="post" onsubmit={submit} class="max-w-2xl space-y-4">
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<legend class="mb-3 text-lg font-semibold">{w.t('ui.ws.offers.details')}</legend>
		<label>
			{w.t('ui.ws.offers.name')}<input class={control} name="title" required maxlength="160" bind:value={form.title} />
		</label>
		<label>
			{w.t('ui.ws.offers.seller')}<select class={control} name="merchant" required bind:value={form.merchantId}>
				{#each data.merchants as seller (seller.id)}<option value={seller.id}>{seller.seller}</option>{/each}
			</select>
		</label>
		<div class="grid gap-3 sm:grid-cols-3">
			<label>
				{w.t('ui.ws.offers.price')}<input
					class={control}
					name="price"
					type="number"
					min="0.50"
					max="999999.99"
					step=".01"
					required
					bind:value={form.price}
				/>
			</label>
			<label>
				{w.t('ui.ws.offers.model')}<select class={control} name="unit" bind:value={form.unit}>
					{#each intervals as unit (unit)}<option value={unit}>
							{w.t(billingLabels[unit].model)}
						</option>{/each}
				</select>
			</label>
			<label>
				{w.t(billingLabels[form.unit].units)}<input
					class={control}
					name="units"
					type="number"
					min="1"
					max={{ day: 3660, month: 36, year: 3 }[form.unit]}
					required
					bind:value={form.units}
				/>
			</label>
		</div>
		<label>
			{w.t('ui.ws.offers.terms')}<textarea
				class={control}
				rows="3"
				name="terms"
				maxlength="5000"
				required
				bind:value={form.terms}></textarea>
		</label>
		<details open={!!(form.from || form.until)}>
			<summary>{w.t('ui.ws.offers.window')}</summary>
			<div class="mt-2 grid gap-3 sm:grid-cols-2">
				<label>
					{w.t('ui.ws.offers.from')}<input
						class={control}
						name="startsAt"
						type="datetime-local"
						bind:value={form.from}
					/>
				</label>
				<label>
					{w.t('ui.ws.offers.until')}<input
						class={control}
						name="endsAt"
						type="datetime-local"
						bind:value={form.until}
					/>
				</label>
			</div>
		</details>
	</fieldset>
	<fieldset disabled={busy}>
		<legend class="mb-2 font-semibold">{w.t('ui.ws.offers.content')}</legend>
		<SearchPicker
			value=""
			label={w.t('ui.ws.offers.content')}
			placeholder={w.t('ui.ws.offers.content')}
			options={choices.filter((i) => !form.selected.includes(i.id)).map((i) => ({ value: i.id, label: i.title }))}
			onchange={(id) => {
				form.selected = [...form.selected, id];
			}}
		/>
		{#each choices.filter((i) => form.selected.includes(i.id)) as item (item.id)}<label
				class="flex min-h-11 items-center gap-2"
			>
				<input type="checkbox" name="items" value={item.id} bind:group={form.selected} /><span class="break-words">
					{item.title}
				</span>
			</label>{/each}
	</fieldset>
	{#if error}<p role="alert">{error}</p>{/if}
	<div class="flex flex-wrap gap-2">
		<Button type="submit" disabled={busy}>{w.t('ui.ws.offers.save')}</Button><Button
			type="button"
			variant="outline"
			disabled={busy}
			onclick={cancel}
		>
			{w.t('ui.ws.offers.cancel')}
		</Button>
	</div>
</form>
