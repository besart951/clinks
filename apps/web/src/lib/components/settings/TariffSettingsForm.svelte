<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { isValidGln, isValidZsr, normalizeZsr } from '@clinks/domain/formats';
	import type { PhysioTariffSettings, PointValue } from '@clinks/domain/physio-tariff';
	import { swissCantons } from '@clinks/domain/swiss-holidays';
	import type { CalendarDate } from '@clinks/domain/records';
	import type { FieldMode } from '@clinks/domain/field-mode';
	import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import type { TariffSettingsInput } from '#lib/features/settings/tariff-settings.svelte';
	import TariffSettingsView from './TariffSettingsView.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The practice's canton, GLN and ZSR as in-place rows that save on their own, and the point values per canton: each
	 * a group of canton, value and start date, edited in one form with its own button.
	 */
	let {
		initial,
		form,
	}: {
		initial: PhysioTariffSettings | null;
		form: { mode: FieldMode; onsave: (change: Partial<TariffSettingsInput>, label: string) => Promise<unknown> };
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const cantons = swissCantons.map((code) => ({ value: code, label: code }));
	const points = $derived(initial?.pointValues ?? []);
	/** The point value open in the form: its index, or `points.length` for a new one. */
	let editing = $state<number | null>(null);
	let draft = $state({ canton: '', value: '', validFrom: '' }),
		invalid = $state('');

	const fields = $derived<InlineFieldSpec[]>([
		{
			key: 'canton',
			label: workspace.t('ui.ws.tariff_settings.canton'),
			value: initial?.canton ?? '',
			kind: 'select',
			searchable: true,
			options: cantons,
		},
		{
			key: 'gln',
			label: workspace.t('ui.ws.tariff_settings.gln'),
			value: initial?.gln ?? '',
			kind: 'gln',
			validate: (value) => (!value || isValidGln(value) ? null : workspace.t('error.ws.physio.gln_invalid')),
		},
		{
			key: 'zsr',
			label: workspace.t('ui.ws.tariff_settings.zsr'),
			value: initial?.zsr ?? '',
			kind: 'zsr',
			validate: (value) => (!value || isValidZsr(value) ? null : workspace.t('ui.ws.tariff_settings.zsr_invalid')),
		},
	]);

	function saveField(field: InlineFieldSpec, value: string) {
		const change: Partial<TariffSettingsInput> =
			field.key === 'canton'
				? { canton: value || null }
				: field.key === 'zsr'
					? { zsr: normalizeZsr(value) }
					: { gln: value };
		return form.onsave(change, field.label);
	}

	const pointLabel = (entry: PointValue) =>
		workspace.t('ui.ws.tariff_settings.point_value_label', { canton: entry.canton });

	function open(index: number) {
		const entry = points[index];
		draft = entry
			? { canton: entry.canton, value: (entry.value / 1000).toFixed(2), validFrom: entry.validFrom }
			: { canton: initial?.canton || 'ZH', value: '', validFrom: `${new Date().getFullYear()}-01-01` };
		invalid = '';
		editing = index;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (editing === null) return;
		const value = Math.round(Number(draft.value.replace(',', '.')) * 1000);
		if (!Number.isFinite(value) || value < 100 || !draft.validFrom)
			return void (invalid = workspace.t('ui.ws.tariff_settings.value_invalid'));
		const entry: PointValue = { canton: draft.canton, value, validFrom: draft.validFrom as CalendarDate };
		const next = points.slice();
		next.splice(editing, editing < points.length ? 1 : 0, entry);
		if ((await form.onsave({ pointValues: next }, pointLabel(entry))) !== null) editing = null;
	}

	function remove(index: number) {
		return form.onsave({ pointValues: points.filter((_, other) => other !== index) }, pointLabel(points[index]));
	}
</script>

{#snippet valueForm()}
	<form class="bg-muted/40 grid gap-3 rounded-lg border p-3" onsubmit={submit} novalidate>
		<!-- Give the date its own row until all three fields fit. -->
		<div class="@container">
			<div class="grid grid-cols-2 items-end gap-2 @lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
				<FormField id="{uid}-canton" label={workspace.t('ui.ws.tariff_settings.canton')}>
					<Choice field={{ id: `${uid}-canton`, searchable: true }} bind:value={draft.canton} options={cantons} />
				</FormField>
				<FormField
					id="{uid}-value"
					label={workspace.t('ui.ws.tariff_settings.value')}
					feedback={{ error: invalid || undefined }}
				>
					<Input
						id="{uid}-value"
						inputmode="decimal"
						bind:value={draft.value}
						aria-invalid={invalid ? true : undefined}
					/>
				</FormField>
				<FormField
					class="col-span-full @lg:col-span-1"
					id="{uid}-from"
					label={workspace.t('ui.ws.tariff_settings.valid_from')}
				>
					<Input id="{uid}-from" type="date" class="min-w-0" bind:value={draft.validFrom} />
				</FormField>
			</div>
		</div>
		<div class="flex justify-end gap-2">
			<Button type="button" variant="ghost" size="sm" onclick={() => (editing = null)}>
				{workspace.t('ui.ws.cancel')}
			</Button>
			<Button type="submit" size="sm">{workspace.t('ui.ws.tariff_settings.save_value')}</Button>
		</div>
	</form>
{/snippet}

{#if form.mode !== 'edit'}<TariffSettingsView settings={initial} />{:else}<div class="grid gap-5">
		<AttributeList list={{ fields }} onsave={saveField} />
		<section class="grid gap-2" aria-labelledby="{uid}-points">
			<h3 id="{uid}-points" class="text-sm font-medium">{workspace.t('ui.ws.tariff_settings.point_values')}</h3>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.tariff_settings.point_values_text')}</p>
			{#if points.length > 0}
				<ul class="divide-y rounded-lg border text-sm">
					{#each points as entry, index (entry.canton + entry.validFrom + index)}
						<li class="grid gap-2 px-3 py-2">
							{#if editing === index}{@render valueForm()}{:else}
								<div class="flex flex-wrap items-center gap-x-3">
									<span class="w-10 font-medium">{entry.canton}</span>
									<span class="tabular-nums">{(entry.value / 1000).toFixed(2)}</span>
									<span class="text-muted-foreground">
										{workspace.t('ui.ws.tariff_settings.valid_from_date', {
											date: workspace.i18n.date(entry.validFrom),
										})}
									</span>
									<span class="ms-auto">
										<RowActions
											label={workspace.t('ui.ws.tariff_settings.actions_for', { canton: entry.canton })}
											actions={[
												{
													label: workspace.t('ui.ws.tariff_settings.edit_value'),
													icon: Pencil,
													onselect: () => open(index),
												},
												{
													label: workspace.t('ui.ws.tariff_settings.remove_value'),
													icon: Trash,
													destructive: true,
													onselect: () => void remove(index),
												},
											]}
										/>
									</span>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if editing === points.length}{@render valueForm()}{:else if editing === null}<Button
					type="button"
					variant="outline"
					size="sm"
					class="justify-self-start"
					onclick={() => open(points.length)}
				>
					<Plus class="size-4" />{workspace.t('ui.ws.tariff_settings.add_value')}
				</Button>{/if}
		</section>
	</div>{/if}
