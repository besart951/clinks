<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { bookingColors, type BookingTypeInput, type BookingTypeView } from '@clinks/contracts/booking-admin';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: BookingPractice } = $props();
	const w = $derived(model.workspace);
	let previous = $state<BookingTypeView>();
	let draft = $state<BookingTypeInput | null>(null);
	const fields = [
		['durationMinutes', 10, 240],
		['bufferBeforeMinutes', 0, 60],
		['bufferAfterMinutes', 0, 60],
		['position', 0, 32767],
	] as const;
	function open(type?: BookingTypeView) {
		previous = type;
		if (type) {
			const { id, revision, archived, ...editable } = $state.snapshot(type);
			void [id, revision, archived];
			draft = editable;
		} else
			draft = {
				name: '',
				description: '',
				service: 'general',
				durationMinutes: 30,
				bufferBeforeMinutes: 0,
				bufferAfterMinutes: 0,
				color: 'emerald',
				onlineBookable: true,
				allowSeries: false,
				maxSeriesCount: 1,
				position: model.types.length,
				assigneeIds: [],
			};
	}
	async function save() {
		if (!draft) return;
		const input = $state.snapshot(draft);
		if (!input.allowSeries) input.maxSeriesCount = 1;
		if (await model.act(() => model.repo.saveType(input, previous))) draft = null;
	}
</script>

<div class="booking-form">
	<div class="booking-row">
		<Button class="min-h-11" onclick={() => open()}>{w.t('ui.ws.booking.add_type')}</Button><Button
			class="min-h-11"
			variant="outline"
			disabled={model.busy}
			onclick={() => model.act(() => model.repo.seedTypes())}
		>
			{w.t('ui.ws.booking.seed_types')}
		</Button>
	</div>
	<ul class="divide-y">
		{#each model.types as type (type.id)}<li class="booking-row py-2">
				<span class="min-w-0 flex-1">
					<strong>{type.name}</strong><small class="block">
						{type.durationMinutes}
						{w.t('ui.ws.booking.minutes')} · {w.t(
							type.onlineBookable ? 'ui.ws.booking.active' : 'ui.ws.booking.paused',
						)}
					</small>
				</span><Button variant="outline" class="min-h-11" onclick={() => open(type)}>{w.t('ui.ws.edit')}</Button>
			</li>{/each}
	</ul>
</div>
<Dialog.Root
	open={draft !== null}
	onOpenChange={(open) => {
		if (!open) draft = null;
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto" closeLabel={w.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{w.t(previous ? 'ui.ws.booking.edit_type' : 'ui.ws.booking.add_type')}</Dialog.Title>
		</Dialog.Header>
		{#if draft}<form
				class="booking-form"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<label>{w.t('ui.ws.booking.name')}<input required maxlength="120" bind:value={draft.name} /></label><label>
					{w.t('ui.ws.booking.description')}<textarea maxlength="1500" bind:value={draft.description}></textarea>
				</label>
				<div class="booking-fields">
					{#each fields as [key, min, max] (key)}<label>
							{w.t('ui.ws.booking.' + key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()))}<input
								type="number"
								required
								{min}
								{max}
								bind:value={draft[key]}
							/>
						</label>{/each}
					<label>
						{w.t('ui.ws.booking.color')}<select bind:value={draft.color}>
							{#each bookingColors as c (c)}<option value={c}>{w.t('ui.ws.booking.color.' + c)}</option>{/each}
						</select>
					</label>
					<label>
						{w.t('ui.ws.booking.service')}<select bind:value={draft.service}>
							<option value={null}>—</option>{#each ['initial', 'general', 'complex', 'home'] as s (s)}<option
									value={s}
								>
									{w.t('ui.ws.booking.service.' + s)}
								</option>{/each}
						</select>
					</label>
				</div>
				<label class="check">
					<input type="checkbox" bind:checked={draft.onlineBookable} />{w.t('ui.ws.booking.online_bookable')}
				</label>
				<label class="check">
					<input
						type="checkbox"
						checked={draft.allowSeries}
						onchange={(e) => {
							if (draft) {
								draft.allowSeries = e.currentTarget.checked;
								draft.maxSeriesCount = draft.allowSeries ? 6 : 1;
							}
						}}
					/>{w.t('ui.ws.booking.allow_series')}
				</label>
				{#if draft.allowSeries}<label>
						{w.t('ui.ws.booking.max_series_count')}<input
							type="number"
							required
							min="2"
							max="12"
							bind:value={draft.maxSeriesCount}
						/>
					</label>{/if}
				<fieldset>
					<legend>{w.t('ui.ws.booking.staff')}</legend><small>
						{w.t('ui.ws.booking.all_if_none')}
					</small>{#each model.staff as person (person.userId)}<label class="check">
							<input type="checkbox" bind:group={draft.assigneeIds} value={person.userId} />{person.displayName}
						</label>{/each}
				</fieldset>
				<div class="booking-row">
					<Button class="min-h-11" type="submit" disabled={model.busy}>
						{w.t('ui.ws.booking.save')}
					</Button>{#if previous}<Button
							class="min-h-11"
							variant="outline"
							type="button"
							disabled={model.busy}
							onclick={async () => {
								const id = previous?.id;
								if (id && (await model.act(() => model.repo.archiveType(id)))) draft = null;
							}}
						>
							{w.t('ui.ws.booking.archive')}
						</Button>{/if}
				</div>
			</form>{/if}
	</Dialog.Content>
</Dialog.Root>
