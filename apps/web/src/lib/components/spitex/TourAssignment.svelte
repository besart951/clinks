<script lang="ts">
	import { minutesToTime, timeToMinutes } from '@clinks/domain/dates';
	import { findPlacement } from '@clinks/domain/tour-slots';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import Choice from '../common/Choice.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { untrack } from 'svelte';
	let {
		actions,
		staff,
		initial,
	}: { actions: TourActions; staff: Person[]; initial: NonNullable<TourActions['assignment']> } = $props();
	const workspace = useWorkspace();
	// A saved treatment can arrive via sync after this sheet opens. Resolve the
	// same ID on every update so the window, duration and submitted revision agree.
	const visit = $derived(actions.model.assignableOpen.find((row) => row.id === initial.visitId));
	const day = $derived(actions.model.slots);
	let person = $state(untrack(() => initial.person ?? ''));
	let requestedTime = $state<string | null>(
		untrack(() => (initial.target === undefined ? null : minutesToTime(initial.target))),
	);
	const time = $derived(requestedTime ?? (visit ? actions.officeClock.format(new Date(visit.start)) : ''));
	const target = $derived(timeToMinutes(time));
	const slot = $derived(visit && day && person && time ? findPlacement([visit], target, person, day) : null);
	const uid = $props.id();
	function close() {
		if (!actions.busy) actions.assignment = null;
	}
</script>

<Sheet.Root
	open
	onOpenChange={(v) => {
		if (!v) close();
	}}
>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full">
		<Sheet.Header>
			<Sheet.Title>{workspace.t('ui.ws.spitex.assign')}</Sheet.Title>
			<Sheet.Description>
				{#if visit}{actions.model.label(visit)} ·
				{/if}
				{workspace.i18n.date(actions.model.date)} · {actions.zone}
				{#if visit?.arrivalWindow}
					· {workspace.t('ui.ws.spitex.window', {
						window: visit.arrivalWindow.from + '–' + visit.arrivalWindow.to,
					})}{/if}
			</Sheet.Description>
		</Sheet.Header>
		<div class="grid gap-4 overflow-y-auto px-4 text-sm">
			{#if !visit}<p role="alert">{workspace.t('ui.ws.suggest.stale')}</p>{:else}
				<div class="grid gap-1">
					<label for={uid}>{workspace.t('ui.ws.time.col_person')}</label>
					<Choice
						id={uid}
						bind:value={person}
						placeholder={workspace.t('ui.ws.employment.choose_person')}
						options={staff.map((p) => ({ value: p.id, label: p.name }))}
					/>
				</div>
				<label class="grid gap-1">
					{workspace.t('ui.ws.tour.target')}<Input
						type="time"
						required
						value={time}
						oninput={(event) => (requestedTime = event.currentTarget.value)}
					/>
				</label>
				{#if person || !day}
					<div
						role="status"
						class="rounded-lg border p-3 {slot?.outside ? 'tint-warning' : slot ? 'tint-success' : 'tint-destructive'}"
					>
						<p class="font-medium tabular-nums">{actions.describe(slot, true)}</p>
						{#if slot?.outside}<p>{workspace.t('ui.ws.tour.outside')}</p>{/if}
						{#if !day}<Button variant="outline" onclick={() => actions.model.resource.reload(true)}>
								{workspace.t('ui.ws.tour.retry')}
							</Button>{/if}
					</div>
				{/if}
			{/if}
		</div>
		<Sheet.Footer>
			<Button
				disabled={!slot || actions.busy}
				onclick={() => visit && slot && actions.save(visit, target, slot, slot.outside)}
			>
				{workspace.t(slot?.outside ? 'ui.ws.tour.confirm' : 'ui.ws.spitex.assign')}
			</Button>
			<Button variant="outline" onclick={close}>{workspace.t('ui.ws.cancel')}</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
