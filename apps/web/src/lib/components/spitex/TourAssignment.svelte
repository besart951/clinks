<script lang="ts">
	import { minutesBetween, timeToMinutes } from '@clinks/domain/dates';
	import { findPlacement } from '@clinks/domain/tour-slots';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import Choice from '../common/Choice.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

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
	let person = $state('');
	let error = $state('');
	function assign() {
		if (!visit || !slot) return;
		error = '';
		void actions.save(visit, target, slot, (message) => (error = message));
	}
	let requestedTime = $state<string | null>(null);
	const time = $derived(
		requestedTime ?? (visit && !visit.durationOnly ? actions.officeClock.format(new Date(visit.start)) : ''),
	);
	const target = $derived(timeToMinutes(time));
	const slot = $derived(visit && day && person && time ? findPlacement([visit], target, person, day) : null);
	const uid = $props.id();
	function close() {
		if (!actions.busy) actions.assignment = null;
	}
</script>

<Sheet.Root
	bind:open={
		() => true,
		(open) => {
			if (!open) close();
		}
	}
>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full [@media(max-height:480px)]:gap-1">
		<Sheet.Header class="[@media(max-height:480px)]:py-2">
			<Sheet.Title>{workspace.t('ui.ws.spitex.assign')}</Sheet.Title>
			<Sheet.Description>
				{#if visit}<span class="block wrap-anywhere">
						{actions.model.label(visit)} · {workspace.t('ui.ws.tour.minutes', {
							count: minutesBetween(visit.start, visit.end),
						})}
					</span>{/if}
				{workspace.i18n.date(actions.model.date)} · {actions.zone}
				{#if visit?.arrivalWindow}
					· <span class="whitespace-nowrap">
						{workspace.t('ui.ws.spitex.window', {
							window: visit.arrivalWindow.from + '–' + visit.arrivalWindow.to,
						})}
					</span>{/if}
			</Sheet.Description>
		</Sheet.Header>
		<div
			aria-busy={actions.busy}
			inert={actions.busy}
			class="grid gap-4 overflow-y-auto px-4 text-sm [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:gap-2"
		>
			{#if !visit}<p role="alert">{workspace.t('ui.ws.suggest.stale')}</p>{:else}
				<div class="grid min-w-0 gap-1">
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
				{#if (person && time) || !day}
					<div
						role="status"
						class="col-span-full rounded-lg border p-3 [@media(max-height:480px)]:p-1 {slot?.outside
							? 'tint-warning'
							: slot
								? 'tint-success'
								: 'tint-destructive'}"
					>
						<p class="font-medium tabular-nums">{actions.describe(slot, true)}</p>

						{#if !day}<Button variant="outline" onclick={() => actions.model.resource.reload(true)}>
								{workspace.t('ui.ws.tour.retry')}
							</Button>{/if}
					</div>
				{/if}
				{#if error}<p role="alert" class="text-destructive col-span-full text-sm">{error}</p>{/if}
			{/if}
		</div>
		<Sheet.Footer
			{@attach actionBar}
			class="[@media(max-height:480px)]:flex-row [@media(max-height:480px)]:justify-end"
		>
			<Button class="pointer-coarse:min-h-11" disabled={!slot || actions.busy} onclick={assign}>
				{workspace.t('ui.ws.spitex.assign')}
			</Button>
			<Button class="pointer-coarse:min-h-11" variant="outline" disabled={actions.busy} onclick={close}>
				{workspace.t('ui.ws.cancel')}
			</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
