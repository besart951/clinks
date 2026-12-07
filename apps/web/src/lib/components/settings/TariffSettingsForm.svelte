<script lang="ts">
	import GlnInput from '#lib/components/common/GlnInput.svelte';
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { isValidGln, isValidZsr, type PhysioTariffSettings } from '@clinks/domain/physio-tariff';
	import { swissCantons } from '@clinks/domain/swiss-holidays';
	import type { CalendarDate } from '@clinks/domain/types';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { TariffSettingsInput } from '#lib/features/settings/tariff-settings.svelte';
	import type { FieldMode } from '@clinks/domain/field-mode';
	import TariffSettingsView from './TariffSettingsView.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The practice's canton, GLN and ZSR, and the point values per canton with the day each applies from. */
	let {
		initial,
		form,
	}: {
		initial: PhysioTariffSettings | null;
		form: { mode: FieldMode; onsave: (input: TariffSettingsInput) => Promise<unknown> };
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const start = untrack(() => initial);
	let canton = $state(start?.canton ?? ''),
		gln = $state(start?.gln ?? ''),
		zsr = $state(start?.zsr ?? ''),
		values = $state(
			(start?.pointValues ?? []).map((entry, index) => ({
				key: index,
				canton: entry.canton,
				value: (entry.value / 1000).toFixed(2),
				validFrom: entry.validFrom as string,
			})),
		),
		errors = $state<Record<string, string>>({}),
		busy = $state(false);
	let next = values.length;
	const cantons = swissCantons.map((code) => ({ value: code, label: code }));

	function add() {
		values.push({ key: next++, canton: canton || 'ZH', value: '', validFrom: `${new Date().getFullYear()}-01-01` });
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const found: Record<string, string> = {};
		if (gln && !isValidGln(gln)) found.gln = workspace.t('error.ws.physio.gln_invalid');
		if (zsr && !isValidZsr(zsr)) found.zsr = workspace.t('ui.ws.tariff_settings.zsr_invalid');
		const pointValues = values.map((entry) => ({
			canton: entry.canton,
			value: Math.round(Number(entry.value.replace(',', '.')) * 1000),
			validFrom: entry.validFrom as CalendarDate,
		}));
		if (pointValues.some((entry) => !Number.isFinite(entry.value) || entry.value < 100 || !entry.validFrom))
			found.values = workspace.t('ui.ws.tariff_settings.value_invalid');
		errors = found;
		if (Object.keys(found).length) return;
		busy = true;
		await form.onsave({ canton: canton || null, gln, zsr: zsr.replace(/[.\s]/g, '').toUpperCase(), pointValues });
		busy = false;
	}
</script>

{#if form.mode !== 'edit'}<TariffSettingsView settings={initial} />{:else}<form class="grid gap-5" onsubmit={submit}>
		<fieldset class="grid gap-3 sm:grid-cols-3">
			<legend class="sr-only">{workspace.t('ui.ws.tariff_settings.practice')}</legend>
			<FormField id="{uid}-canton" label={workspace.t('ui.ws.tariff_settings.canton')}>
				<Choice id="{uid}-canton" bind:value={canton} searchable options={[{ value: '', label: '–' }, ...cantons]} />
			</FormField>
			<FormField
				id="{uid}-gln"
				label={workspace.t('ui.ws.tariff_settings.gln')}
				format={workspace.t('ui.ws.format.gln')}
				error={errors.gln}
			>
				<GlnInput id="{uid}-gln" bind:value={gln} aria-invalid={errors.gln ? true : undefined} />
			</FormField>
			<FormField
				id="{uid}-zsr"
				label={workspace.t('ui.ws.tariff_settings.zsr')}
				format={workspace.t('ui.ws.format.zsr')}
				error={errors.zsr}
			>
				<Input
					id="{uid}-zsr"
					bind:value={zsr}
					autocapitalize="characters"
					spellcheck={false}
					maxlength={7}
					pattern={'[A-Za-z]\\d{6}'}
					aria-invalid={errors.zsr ? true : undefined}
				/>
			</FormField>
		</fieldset>
		<fieldset class="@container grid gap-2">
			<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.tariff_settings.point_values')}</legend>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.tariff_settings.point_values_text')}</p>
			{#each values as entry, index (entry.key)}
				<!-- Two by two on a phone, one row once the card is wide enough: a date input does not shrink below its content. -->
				<div class="grid grid-cols-2 items-end gap-2 @lg:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
					<FormField id="{uid}-c{index}" label={workspace.t('ui.ws.tariff_settings.canton')}>
						<Choice id="{uid}-c{index}" bind:value={entry.canton} searchable options={cantons} />
					</FormField>
					<FormField id="{uid}-v{index}" label={workspace.t('ui.ws.tariff_settings.value')}>
						<Input id="{uid}-v{index}" inputmode="decimal" bind:value={entry.value} />
					</FormField>
					<FormField id="{uid}-f{index}" label={workspace.t('ui.ws.tariff_settings.valid_from')}>
						<Input id="{uid}-f{index}" type="date" class="min-w-0" bind:value={entry.validFrom} />
					</FormField>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						class="justify-self-end @lg:justify-self-auto"
						aria-label={workspace.t('ui.ws.tariff_settings.remove_value')}
						onclick={() => values.splice(index, 1)}
					>
						<Trash class="size-4" />
					</Button>
				</div>
			{/each}
			{#if errors.values}<p class="text-destructive text-xs" role="alert">{errors.values}</p>{/if}
			<Button type="button" variant="outline" size="sm" class="justify-self-start" onclick={add}>
				<Plus class="size-4" />{workspace.t('ui.ws.tariff_settings.add_value')}
			</Button>
		</fieldset>
		<Button type="submit" class="justify-self-start" disabled={busy}>{workspace.t('ui.save')}</Button>
	</form>{/if}
