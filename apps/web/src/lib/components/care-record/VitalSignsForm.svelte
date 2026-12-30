<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { vitalFields, type VitalField, type VitalValues, type VitalWarning } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import { parseVital, vitalLabels, vitalText, vitalUnit } from '#lib/features/care/record-fields';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * Vital signs as measured on a visit: big fields for the phone, the warnings of the client's limits while
	 * typing, and at least one value before saving.
	 */
	let {
		warn,
		onsave,
	}: {
		warn: (values: Partial<VitalValues>) => VitalWarning[];
		onsave: (values: VitalValues, note: string) => Promise<unknown>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const empty = () => Object.fromEntries(vitalFields.map((field) => [field, ''])) as Record<VitalField, string>;
	let text = $state(empty()),
		note = $state(''),
		error = $state(''),
		saved = $state(false),
		busy = $state(false);
	const values = $derived(
		Object.fromEntries(vitalFields.map((field) => [field, parseVital(field, text[field])])) as VitalValues,
	);
	const invalid = $derived(vitalFields.filter((field) => Number.isNaN(values[field])));
	const warnings = $derived(invalid.length ? [] : warn(values));
	const decimals = new Set<VitalField>(['weightGrams', 'temperatureTenths', 'glucoseTenths']);

	function warning(item: VitalWarning) {
		return workspace.t(item.direction === 'above' ? 'ui.ws.record.warn_above' : 'ui.ws.record.warn_below', {
			value: `${vitalText(item.field, item.value)} ${vitalUnit(item.field)}`,
			limit: vitalText(item.field, item.limit),
			name: workspace.t(vitalLabels[item.field]),
		});
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		saved = false;
		if (invalid.length || vitalFields.every((field) => values[field] === null))
			return void (error = workspace.t('ui.ws.record.vital_required'));
		busy = true;
		error = '';
		try {
			await onsave(values, note.trim());
			text = empty();
			note = '';
			saved = true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="@container grid gap-4" onsubmit={submit}>
	<div class="grid grid-cols-2 items-end gap-3 @lg:grid-cols-3">
		{#each vitalFields as field (field)}
			<FormField
				class={field === 'spo2' ? 'col-span-full' : 'min-w-0 [overflow-wrap:anywhere]'}
				id="{uid}-{field}"
				label="{workspace.t(vitalLabels[field])} ({vitalUnit(field)})"
			>
				<Input
					id="{uid}-{field}"
					inputmode={decimals.has(field) ? 'decimal' : 'numeric'}
					autocomplete="off"
					class="h-12 text-lg tabular-nums"
					aria-invalid={invalid.includes(field) || warnings.some((item) => item.field === field) ? true : undefined}
					bind:value={text[field]}
				/>
			</FormField>
		{/each}
	</div>
	<div aria-live="polite">
		{#if warnings.length}
			<ul
				class="grid gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
			>
				{#each warnings as item (item.field)}
					<li class="flex items-start gap-2">
						<TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{warning(item)}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	<FormField id="{uid}-note" label={workspace.t('ui.ws.record.vital_note')}>
		<Textarea id="{uid}-note" rows={2} bind:value={note} />
	</FormField>
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	{#if saved}<p class="text-sm text-emerald-700 dark:text-emerald-300" role="status">
			{workspace.t('ui.ws.record.vital_saved')}
		</p>{/if}
	<Button type="submit" size="lg" class="justify-self-stretch @sm:justify-self-start" disabled={busy}>
		{workspace.t('ui.ws.record.vital_save')}
	</Button>
</form>
