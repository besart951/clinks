<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { bookingColors, type BookingTypeInput, type BookingTypeView } from '@clinks/contracts/booking-admin';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: BookingPractice } = $props();
	const workspace = $derived(model.workspace);
	const uid = $props.id();
	const services = ['initial', 'general', 'complex', 'home'] as const;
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
	function label(key: (typeof fields)[number][0]) {
		if (key === 'durationMinutes') return workspace.t('ui.ws.booking.duration_field');
		return workspace.t('ui.ws.booking.' + key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()));
	}

	function setSeries(on: boolean) {
		if (!draft) return;
		draft.allowSeries = on;
		draft.maxSeriesCount = on ? 6 : 1;
	}

	function toggleAssignee(userId: string, on: boolean) {
		if (!draft) return;
		draft.assigneeIds = on ? [...draft.assigneeIds, userId] : draft.assigneeIds.filter((id) => id !== userId);
	}

	async function save() {
		if (!draft) return;
		const input = $state.snapshot(draft);
		if (!input.allowSeries) input.maxSeriesCount = 1;
		if (await model.act(() => model.repo.saveType(input, previous))) draft = null;
	}
</script>

<div class="grid min-w-0 gap-3">
	<div class="flex flex-wrap gap-2">
		<Button onclick={() => open()}>{workspace.t('ui.ws.booking.add_type')}</Button><Button
			variant="outline"
			disabled={model.busy}
			onclick={() => model.act(() => model.repo.seedTypes())}
		>
			{workspace.t('ui.ws.booking.seed_types')}
		</Button>
	</div>
	<ul class="divide-y rounded-lg border">
		{#each model.types as type (type.id)}<li class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
				<span class="min-w-0 flex-1">
					<span class="block font-medium">{type.name}</span>
					<span class="text-muted-foreground block text-[13px]">
						{type.durationMinutes}
						{workspace.t('ui.ws.booking.minutes')} · {workspace.t(
							type.onlineBookable ? 'ui.ws.booking.active' : 'ui.ws.booking.paused',
						)}
					</span>
				</span><Button variant="outline" size="sm" onclick={() => open(type)}>{workspace.t('ui.ws.edit')}</Button>
			</li>{/each}
	</ul>
</div>
<Dialog.Root
	open={draft !== null}
	onOpenChange={(open) => {
		if (!open) draft = null;
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto" closeLabel={workspace.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{workspace.t(previous ? 'ui.ws.booking.edit_type' : 'ui.ws.booking.add_type')}</Dialog.Title>
		</Dialog.Header>
		{#if draft}<form
				class="grid min-w-0 gap-4"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<FormField id="{uid}-name" label={workspace.t('ui.ws.booking.name')}>
					<Input id="{uid}-name" required maxlength={120} bind:value={draft.name} />
				</FormField>
				<FormField id="{uid}-description" label={workspace.t('ui.ws.booking.description')}>
					<Textarea id="{uid}-description" rows={3} maxlength={1500} bind:value={draft.description} />
				</FormField>
				<div class="grid items-end gap-3 sm:grid-cols-2">
					{#each fields as [key, min, max] (key)}
						<FormField id="{uid}-{key}" label={label(key)}>
							<Input id="{uid}-{key}" type="number" inputmode="numeric" required {min} {max} bind:value={draft[key]} />
						</FormField>
					{/each}
					<FormField id="{uid}-color" label={workspace.t('ui.ws.booking.color')}>
						<Choice
							id="{uid}-color"
							value={draft.color}
							options={bookingColors.map((c) => ({ value: c, label: workspace.t('ui.ws.booking.color.' + c) }))}
							onchange={(value) => {
								const color = bookingColors.find((c) => c === value);
								if (draft && color) draft.color = color;
							}}
						/>
					</FormField>
					<FormField id="{uid}-service" label={workspace.t('ui.ws.booking.service')}>
						<Choice
							id="{uid}-service"
							value={draft.service ?? ''}
							options={[
								{ value: '', label: '—' },
								...services.map((s) => ({ value: s, label: workspace.t('ui.ws.booking.service.' + s) })),
							]}
							onchange={(value) => {
								if (draft) draft.service = services.find((s) => s === value) ?? null;
							}}
						/>
					</FormField>
				</div>
				<label for="{uid}-online" class="flex min-h-11 items-center gap-3 text-sm">
					<Switch id="{uid}-online" bind:checked={draft.onlineBookable} />{workspace.t('ui.ws.booking.online_bookable')}
				</label>
				<label for="{uid}-series" class="flex min-h-11 items-center gap-3 text-sm">
					<Switch id="{uid}-series" checked={draft.allowSeries} onCheckedChange={setSeries} />{workspace.t(
						'ui.ws.booking.allow_series',
					)}
				</label>
				{#if draft.allowSeries}
					<FormField id="{uid}-series-count" label={workspace.t('ui.ws.booking.max_series_count')} class="sm:max-w-48">
						<Input
							id="{uid}-series-count"
							type="number"
							inputmode="numeric"
							required
							min={2}
							max={12}
							bind:value={draft.maxSeriesCount}
						/>
					</FormField>
				{/if}
				<fieldset class="grid gap-2">
					<legend class="text-sm font-medium">{workspace.t('ui.ws.booking.staff')}</legend>
					<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.booking.all_if_none')}</p>
					{#each model.staff as person (person.userId)}
						<label for="{uid}-staff-{person.userId}" class="flex min-h-10 items-center gap-3 text-sm">
							<Checkbox
								id="{uid}-staff-{person.userId}"
								checked={draft.assigneeIds.includes(person.userId)}
								onCheckedChange={(on) => toggleAssignee(person.userId, on === true)}
							/>{person.displayName}
						</label>
					{/each}
				</fieldset>
				<Dialog.Footer>
					{#if previous}<Button
							variant="outline"
							type="button"
							disabled={model.busy}
							onclick={async () => {
								const id = previous?.id;
								if (id && (await model.act(() => model.repo.archiveType(id)))) draft = null;
							}}
						>
							{workspace.t('ui.ws.booking.archive')}
						</Button>{/if}
					<Button type="submit" disabled={model.busy}>{workspace.t('ui.ws.booking.save')}</Button>
				</Dialog.Footer>
			</form>{/if}
	</Dialog.Content>
</Dialog.Root>
