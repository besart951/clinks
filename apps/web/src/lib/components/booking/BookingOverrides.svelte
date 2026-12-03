<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import {
		bookingCantons,
		availabilityOverrideInput,
		type AvailabilityOverrideInput,
		type BookingConflict,
	} from '@clinks/contracts/booking-admin';
	import { swissPublicHolidays } from '@clinks/domain/swiss-holidays';
	import { today, timeToMinutes } from '@clinks/domain/dates';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	import { href } from '#lib/navigation';
	let { model }: { model: BookingPractice } = $props();
	const workspace = $derived(model.workspace);
	const uid = $props.id();
	let show = $state(false);
	let form = $state<AvailabilityOverrideInput>(initial());
	let times = $state({ partial: false, start: '08:00', end: '12:00' });
	let conflicts = $state<BookingConflict[]>([]);
	let pending = $state(false);
	function initialHoliday() {
		return { canton: model.settings?.canton ?? 'ZH', year: new Date().getFullYear(), preview: false };
	}
	let holiday = $state(initialHoliday());
	function initial(): AvailabilityOverrideInput {
		return {
			userId: model.manage ? null : (workspace.session.user?.id ?? null),
			kind: model.manage ? 'practice_holiday' : 'absence',
			startsOn: today(),
			endsOn: today(),
			startMinute: null,
			endMinute: null,
			label: '',
		};
	}
	const kinds = $derived(
		model.manage
			? (['practice_holiday', 'vacation', 'absence', 'custom_hours'] as const)
			: (['vacation', 'absence', 'custom_hours'] as const),
	);

	function setKind(value: string) {
		const kind = kinds.find((entry) => entry === value);
		if (!kind) return;
		form.kind = kind;
		if (kind === 'practice_holiday') form.userId = null;
	}
	const input = $derived({
		...form,
		startMinute: times.partial || form.kind === 'custom_hours' ? timeToMinutes(times.start) : null,
		endMinute: times.partial || form.kind === 'custom_hours' ? timeToMinutes(times.end) : null,
	});
	async function save(confirm: boolean) {
		if (pending) return;
		pending = true;
		try {
			const reply = await workspace.run(() => model.repo.saveOverride($state.snapshot(input), confirm));
			if (!reply) return;
			if (!reply.override) {
				conflicts = reply.conflicts;
				return;
			}
			conflicts = [];
			show = false;
			await model.load();
		} finally {
			pending = false;
		}
	}
</script>

<div class="grid min-w-0 gap-4">
	<Button
		class="justify-self-start"
		variant="outline"
		onclick={() => {
			form = initial();
			times = { partial: false, start: '08:00', end: '12:00' };
			show = true;
		}}
	>
		{workspace.t('ui.ws.booking.add_override')}
	</Button>
	{#if show}<form
			class="grid min-w-0 gap-4 rounded-lg border p-4"
			onsubmit={(e) => {
				e.preventDefault();
				void save(false);
			}}
		>
			<div class="grid items-end gap-3 sm:grid-cols-2">
				<FormField id="{uid}-kind" label={workspace.t('ui.ws.booking.override_kind')}>
					<Choice
						id="{uid}-kind"
						value={form.kind}
						options={kinds.map((kind) => ({ value: kind, label: workspace.t('ui.ws.booking.' + kind) }))}
						onchange={setKind}
					/>
				</FormField>
				{#if model.manage && form.kind !== 'practice_holiday'}
					<FormField id="{uid}-for" label={workspace.t('ui.ws.booking.schedule_for')}>
						<Choice
							id="{uid}-for"
							value={form.userId ?? ''}
							options={[
								{ value: '', label: workspace.t('ui.ws.booking.whole_practice') },
								...model.staff.map((staff) => ({ value: staff.userId, label: staff.displayName })),
							]}
							onchange={(value) => (form.userId = model.staff.find((staff) => staff.userId === value)?.userId ?? null)}
						/>
					</FormField>
				{/if}
				<FormField id="{uid}-starts" label={workspace.t('ui.ws.booking.starts_on')}>
					<Input
						id="{uid}-starts"
						required
						type="date"
						bind:value={form.startsOn}
						onchange={() => {
							if (form.endsOn < form.startsOn) form.endsOn = form.startsOn;
						}}
					/>
				</FormField>
				<FormField id="{uid}-ends" label={workspace.t('ui.ws.booking.ends_on')}>
					<Input id="{uid}-ends" required type="date" min={form.startsOn} bind:value={form.endsOn} />
				</FormField>
			</div>
			{#if form.kind !== 'custom_hours'}
				<label for="{uid}-partial" class="flex min-h-11 items-center gap-3 text-sm">
					<Switch id="{uid}-partial" bind:checked={times.partial} />{workspace.t('ui.ws.booking.partial')}
				</label>
			{/if}
			{#if times.partial || form.kind === 'custom_hours'}
				<div class="grid grid-cols-2 items-end gap-3 sm:max-w-sm">
					<FormField id="{uid}-from" label={workspace.t('ui.ws.booking.from')}>
						<Input id="{uid}-from" type="time" required bind:value={times.start} />
					</FormField>
					<FormField id="{uid}-until" label={workspace.t('ui.ws.booking.until')}>
						<Input id="{uid}-until" type="time" required bind:value={times.end} />
					</FormField>
				</div>
			{/if}
			<FormField id="{uid}-label" label={workspace.t('ui.ws.booking.label')}>
				<Input id="{uid}-label" maxlength={200} bind:value={form.label} />
			</FormField>
			<div class="flex flex-wrap justify-end gap-2">
				<Button variant="ghost" type="button" onclick={() => (show = false)}>{workspace.t('ui.ws.cancel')}</Button>
				<Button type="submit" disabled={pending || !availabilityOverrideInput.safeParse(input).success}>
					{workspace.t('ui.ws.booking.save')}
				</Button>
			</div>
		</form>{/if}
	{#if model.overrides.length}<ul class="divide-y rounded-lg border">
			{#each model.overrides as row (row.id)}<li class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
					<span class="min-w-0 flex-1">
						<span class="block font-medium">{row.label || workspace.t('ui.ws.booking.' + row.kind)}</span>
						<span class="text-muted-foreground block text-[13px]">
							{workspace.i18n.date(row.startsOn)} – {workspace.i18n.date(row.endsOn)} · {model.staff.find(
								(s) => s.userId === row.userId,
							)?.displayName ?? workspace.t(row.userId ? 'ui.ws.booking.my_schedule' : 'ui.ws.booking.whole_practice')}
						</span>
					</span>{#if model.manage || row.userId === workspace.session.user?.id}<Button
							variant="ghost"
							size="sm"
							onclick={() => model.act(() => model.repo.removeOverride(row.id))}
						>
							{workspace.t('ui.ws.booking.remove')}
						</Button>{/if}
				</li>{/each}
		</ul>{/if}
	{#if model.manage}<details class="grid gap-3">
			<summary class="cursor-pointer py-3 text-sm font-medium">
				{workspace.t('ui.ws.booking.holidays')}
			</summary>
			<div class="grid grid-cols-2 items-end gap-3 sm:max-w-sm">
				<FormField id="{uid}-canton" label={workspace.t('ui.ws.booking.canton')}>
					<Choice
						id="{uid}-canton"
						value={holiday.canton}
						options={bookingCantons.map((c) => ({ value: c, label: c }))}
						onchange={(value) => (holiday.canton = bookingCantons.find((c) => c === value) ?? holiday.canton)}
					/>
				</FormField>
				<FormField id="{uid}-year" label={workspace.t('ui.ws.booking.year')}>
					<Input id="{uid}-year" type="number" inputmode="numeric" min={1900} max={2199} bind:value={holiday.year} />
				</FormField>
			</div>
			<Button
				variant="outline"
				class="justify-self-start"
				disabled={!(holiday.year >= 1900 && holiday.year <= 2199)}
				onclick={() => (holiday.preview = true)}
			>
				{workspace.t('ui.ws.booking.preview_holidays')}
			</Button>
			{#if holiday.preview && holiday.year >= 1900 && holiday.year <= 2199}<ul class="grid gap-1 text-sm">
					{#each swissPublicHolidays(holiday.canton, holiday.year) as h (h.date)}<li>
							{workspace.i18n.date(h.date)} · {h.label}
						</li>{/each}
				</ul>
				<Button
					class="justify-self-start"
					disabled={model.busy}
					onclick={() => model.act(() => model.repo.importHolidays(holiday.canton, holiday.year))}
				>
					{workspace.t('ui.ws.booking.import_holidays')}
				</Button>{/if}
		</details>{/if}
</div>
<Dialog.Root
	open={conflicts.length > 0}
	onOpenChange={(open) => {
		if (!open) conflicts = [];
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto" closeLabel={workspace.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.booking.conflict_title')}</Dialog.Title><Dialog.Description>
				{workspace.t('ui.ws.booking.conflict_text')}
			</Dialog.Description>
		</Dialog.Header>
		<ul class="grid gap-1">
			{#each conflicts as c (c.appointmentId)}<li>
					<a
						class="block min-h-11 content-center text-sm underline"
						href={href('/calendar?appointment=' + c.appointmentId)}
					>
						{workspace.i18n.format(new Date(c.startsAt), { dateStyle: 'medium', timeStyle: 'short' })} · {c.patientName}
					</a>
				</li>{/each}
		</ul>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (conflicts = [])}>{workspace.t('ui.ws.cancel')}</Button><Button
				disabled={pending}
				onclick={() => save(true)}
			>
				{workspace.t('ui.ws.booking.confirm_conflict')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
