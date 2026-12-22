<script lang="ts">
	import Tag from '@lucide/svelte/icons/tag';
	import ListVideo from '@lucide/svelte/icons/list-video';

	import { untrack } from 'svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import type { OfferManagement, OfferView, OfferWrite } from '@clinks/contracts/media-offers';
	import { offerWrite } from '@clinks/contracts/media-offers';
	import { newId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '#lib/components/common/Choice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		data,
		value,
		busy,
		save,
		cancel,
	}: {
		data: OfferManagement & { version?: string };
		value: OfferView | null;
		busy: boolean;
		save: (input: OfferWrite) => Promise<void>;
		cancel: () => void;
	} = $props();
	const workspace = useWorkspace();
	function local(value?: string | null) {
		if (!value) return '';
		const d = new Date(value);
		if (!Number.isFinite(d.getTime())) return '';
		return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
	}
	function initial(row: OfferView | null) {
		return {
			title: row?.title ?? data.choices.find((c) => c.id === data.version)?.title ?? '',
			terms: row?.terms ?? '',
			merchantId: row?.merchantId ?? data.merchants[0]?.id ?? '',
			price: row ? row.amountRappen / 100 : undefined,
			unit: row?.unit ?? 'day',
			units: row?.units ?? 1,
			from: local(row?.startsAt),
			until: local(row?.endsAt),
			selected: row?.items.map((i) => i.id) ?? data.choices.filter((c) => c.id === data.version).map((c) => c.id),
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
			startsAt: form.from ? (new Date(form.from).toJSON() ?? '') : null,
			endsAt: form.until ? (new Date(form.until).toJSON() ?? '') : null,
			items: choices.filter((i) => form.selected.includes(i.id)).map(({ id, kind }) => ({ id, kind })),
		});
		if (!parsed.success) {
			error = workspace.t('error.validation');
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
				label={workspace.t('ui.ws.offers.seller')}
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
					label={workspace.t('ui.ws.offers.model')}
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
			label={workspace.t('ui.ws.offers.content')}
			placeholder={workspace.t('ui.ws.offers.content')}
			options={choices.filter((i) => !form.selected.includes(i.id)).map((i) => ({ value: i.id, label: i.title }))}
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
			onclick={cancel}
		>
			{workspace.t('ui.ws.offers.cancel')}
		</Button>
	</div>
</form>
