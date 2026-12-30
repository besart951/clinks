<script lang="ts">
	import { untrack } from 'svelte';
	import { defaultVitalLimits, vitalFields, type VitalField, type VitalLimitSet } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { parseVital, vitalLabels, vitalText, vitalUnit } from '#lib/features/care/record-fields';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The client's lower and upper limits per value; an empty field keeps the usual limit shown as placeholder. */
	let { initial, onsave }: { initial: VitalLimitSet; onsave: (limits: VitalLimitSet) => Promise<void> } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const start = untrack(() => initial);
	const usual: VitalLimitSet = defaultVitalLimits;
	let rows = $state(
		vitalFields.map((field) => ({
			field,
			min: vitalText(field, start[field]?.min ?? null),
			max: vitalText(field, start[field]?.max ?? null),
		})),
	);
	let error = $state(''),
		busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		const limits: VitalLimitSet = {};
		for (const row of rows) {
			const min = parseVital(row.field, row.min);
			const max = parseVital(row.field, row.max);
			if (Number.isNaN(min) || Number.isNaN(max) || (min !== null && max !== null && min > max))
				return void (error = workspace.t('error.validation'));
			if (min !== null || max !== null)
				limits[row.field as VitalField] = { ...(min !== null && { min }), ...(max !== null && { max }) };
		}
		busy = true;
		error = '';
		try {
			await onsave(limits);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="grid gap-3" onsubmit={submit}>
	<div
		class="text-muted-foreground grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] gap-2 text-xs font-medium"
		aria-hidden="true"
	>
		<span></span><span>{workspace.t('ui.ws.record.limit_min')}</span><span>
			{workspace.t('ui.ws.record.limit_max')}
		</span>
	</div>
	{#each rows as row (row.field)}
		{@const name = `${workspace.t(vitalLabels[row.field])} (${vitalUnit(row.field)})`}
		<div class="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-2">
			<span id="{uid}-{row.field}" class="text-sm">{name}</span>
			<Input
				inputmode="decimal"
				aria-label="{name} {workspace.t('ui.ws.record.limit_min')}"
				placeholder={vitalText(row.field, usual[row.field]?.min ?? null)}
				bind:value={row.min}
			/>
			<Input
				inputmode="decimal"
				aria-label="{name} {workspace.t('ui.ws.record.limit_max')}"
				placeholder={vitalText(row.field, usual[row.field]?.max ?? null)}
				bind:value={row.max}
			/>
		</div>
	{/each}
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<Button type="submit" class="justify-self-start" disabled={busy}>{workspace.t('ui.save')}</Button>
</form>
