<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import type { AppointmentId } from '@clinks/domain/ids';
	import { woundArea } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Input } from '@clinks/ui/components/ui/input';
	import Bandage from '@lucide/svelte/icons/bandage';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { CareRecord } from '#lib/features/care/care-record.svelte';
	import type { WoundView } from '#lib/features/care/record-timeline';
	import { useWorkspace } from '#lib/workspace.svelte';
	import WoundEntryForm from './WoundEntryForm.svelte';

	/**
	 * Open wounds with their latest dressing, the change of area since the entry before, a photo if one is linked,
	 * and a new entry. On a visit (`appointmentId`) staff add entries; planners also add and close wounds.
	 */
	let { model, appointmentId = null }: { model: CareRecord; appointmentId?: AppointmentId | null } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let adding = $state<WoundView | null>(null),
		creating = $state(false),
		location = $state(''),
		kind = $state(''),
		error = $state('');
	let busy = $state(false);

	function trend(view: WoundView) {
		if (!view.trend) return null;
		const value = Math.round(view.trend.change * 10_000);
		const text = `${value > 0 ? '+' : value < 0 ? '− ' : ''}${workspace.i18n.percent(Math.abs(value))}`;
		return { text, tone: value > 0 ? ('warning' as const) : ('success' as const) };
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		if (!location.trim()) return void (error = workspace.t('error.validation'));
		busy = true;
		error = '';
		const saved = await workspace.run(
			() => model.actions.addWound({ location: location.trim(), kind: kind.trim(), since: null }),
			{
				onError: (message) => {
					error = message;
				},
			},
		);
		busy = false;
		if (saved === null) return;
		creating = false;
		location = kind = error = '';
	}
</script>

<AccordionSection
	section={{
		id: 'care.wounds',
		icon: Bandage,
		title: workspace.t('ui.ws.record.wounds'),
		count: model.wounds.length,
		add: model.canWrite ? { label: workspace.t('ui.ws.record.wound_new'), onadd: () => (creating = true) } : undefined,
	}}
>
	<ul class="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
		{#each model.wounds as view (view.wound.id)}
			{@const latest = view.entries[0]}
			{@const change = trend(view)}
			{@const photo = latest && model.photo(latest)}
			<li class="bg-muted/30 grid gap-2 rounded-lg border p-3 text-[13px]">
				<div class="flex flex-wrap items-start justify-between gap-2">
					<div>
						<p class="font-medium">{view.wound.location}</p>
						{#if view.wound.kind}<p class="text-muted-foreground">{view.wound.kind}</p>{/if}
					</div>
					{#if change}
						<StatusBadge tone={change.tone} label={workspace.t('ui.ws.record.wound_trend', { change: change.text })} />
					{/if}
				</div>
				{#if latest}
					<div class="flex gap-3">
						{#if photo}
							<img
								src={photo.dataUrl}
								alt={workspace.t('ui.ws.record.wound_photo_alt', { location: view.wound.location })}
								class="size-16 shrink-0 rounded-md border object-cover"
							/>
						{/if}
						<dl class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
							<dt class="text-muted-foreground">{workspace.t('ui.ws.record.wound_size')}</dt>
							<dd class="tabular-nums">
								{#if latest.lengthMm !== null && latest.widthMm !== null}
									{latest.lengthMm} × {latest.widthMm} mm · {woundArea(latest)} mm²
								{:else}–{/if}
							</dd>
							{#if latest.condition}<dt class="text-muted-foreground">{workspace.t('ui.ws.record.wound_condition')}</dt>
								<dd>{latest.condition}</dd>{/if}
							{#if latest.material}<dt class="text-muted-foreground">{workspace.t('ui.ws.record.wound_material')}</dt>
								<dd>{latest.material}</dd>{/if}
							{#if latest.changeEveryDays}
								<dt class="text-muted-foreground">{workspace.t('ui.ws.record.wound_change')}</dt>
								<dd>
									{latest.changeEveryDays === 1
										? workspace.t('ui.ws.spitex.daily')
										: workspace.t('ui.ws.record.wound_every_days', { count: latest.changeEveryDays })}
								</dd>
							{/if}
						</dl>
					</div>
					<p class="text-muted-foreground text-xs">{workspace.i18n.dateTime(latest.recordedAt)}</p>
				{:else}
					<p class="text-muted-foreground">{workspace.t('ui.ws.record.wound_no_entries')}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if model.canWrite || appointmentId}
						<Button variant="outline" size="sm" class="touch-target" onclick={() => (adding = view)}>
							<Plus class="size-4" />{workspace.t('ui.ws.record.wound_entry')}
						</Button>
					{/if}
					{#if model.canWrite}
						<Button
							variant="ghost"
							size="sm"
							class="touch-target"
							onclick={() => workspace.run(() => model.actions.healWound(view.wound))}
						>
							{workspace.t('ui.ws.record.wound_healed')}
						</Button>
					{/if}
				</div>
			</li>
		{:else}
			<li class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.record.wounds_none')}</li>
		{/each}
	</ul>
</AccordionSection>

<Dialog.Root open={adding !== null} onOpenChange={(value) => !value && (adding = null)}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-md">
		{#if adding}
			{@const view = adding}
			<Dialog.Header>
				<Dialog.Title>{workspace.t('ui.ws.record.wound_entry')}</Dialog.Title>
				<Dialog.Description>{view.wound.location}</Dialog.Description>
			</Dialog.Header>
			<WoundEntryForm
				entry={{
					woundId: view.wound.id,
					photos: model.photos,
					material: view.entries[0]?.material ?? '',
					changeEveryDays: view.entries[0]?.changeEveryDays ?? null,
				}}
				onsave={async (input) => {
					await model.actions.addWoundEntry(input, appointmentId);
					adding = null;
				}}
			/>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={creating}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-md">
		<form class="grid gap-4" onsubmit={create}>
			<Dialog.Header><Dialog.Title>{workspace.t('ui.ws.record.wound_new')}</Dialog.Title></Dialog.Header>
			<FormField
				id="{uid}-location"
				label={workspace.t('ui.ws.record.wound_location')}
				feedback={{ error: error || undefined }}
			>
				<Input id="{uid}-location" bind:value={location} />
			</FormField>
			<FormField id="{uid}-kind" label={workspace.t('ui.ws.record.wound_kind')}>
				<Input id="{uid}-kind" bind:value={kind} />
			</FormField>
			<Dialog.Footer>
				<Button type="button" variant="outline" disabled={busy} onclick={() => (creating = false)}>
					{workspace.t('ui.ws.cancel')}
				</Button>
				<Button type="submit" disabled={busy}>{workspace.t('ui.save')}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
