<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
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
	const w = $derived(model.workspace);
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
			userId: model.manage ? null : (w.session.user?.id ?? null),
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
			? ['practice_holiday', 'vacation', 'absence', 'custom_hours']
			: ['vacation', 'absence', 'custom_hours'],
	);
	const input = $derived({
		...form,
		startMinute: times.partial || form.kind === 'custom_hours' ? timeToMinutes(times.start) : null,
		endMinute: times.partial || form.kind === 'custom_hours' ? timeToMinutes(times.end) : null,
	});
	async function save(confirm: boolean) {
		if (pending) return;
		pending = true;
		try {
			const reply = await w.run(() => model.repo.saveOverride($state.snapshot(input), confirm));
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

<div class="booking-form">
	<Button
		class="min-h-11 justify-self-start"
		variant="outline"
		onclick={() => {
			form = initial();
			times = { partial: false, start: '08:00', end: '12:00' };
			show = true;
		}}
	>
		{w.t('ui.ws.booking.add_override')}
	</Button>
	{#if show}<form
			class="booking-form rounded-lg border p-3"
			onsubmit={(e) => {
				e.preventDefault();
				void save(false);
			}}
		>
			<div class="booking-fields">
				<label>
					{w.t('ui.ws.booking.override_kind')}<select
						bind:value={form.kind}
						onchange={(e) => {
							if (e.currentTarget.value === 'practice_holiday') form.userId = null;
						}}
					>
						{#each kinds as kind (kind)}<option value={kind}>{w.t('ui.ws.booking.' + kind)}</option>{/each}
					</select>
				</label>
				{#if model.manage && form.kind !== 'practice_holiday'}<label>
						{w.t('ui.ws.booking.schedule_for')}<select bind:value={form.userId}>
							<option value={null}>
								{w.t('ui.ws.booking.whole_practice')}
							</option>{#each model.staff as staff (staff.userId)}<option value={staff.userId}>
									{staff.displayName}
								</option>{/each}
						</select>
					</label>{/if}
				<label>
					{w.t('ui.ws.booking.starts_on')}<input
						required
						type="date"
						bind:value={form.startsOn}
						onchange={() => {
							if (form.endsOn < form.startsOn) form.endsOn = form.startsOn;
						}}
					/>
				</label><label>
					{w.t('ui.ws.booking.ends_on')}<input required type="date" min={form.startsOn} bind:value={form.endsOn} />
				</label>
			</div>
			{#if form.kind !== 'custom_hours'}<label class="check">
					<input type="checkbox" bind:checked={times.partial} />{w.t('ui.ws.booking.partial')}
				</label>{/if}
			{#if times.partial || form.kind === 'custom_hours'}<div class="booking-fields">
					<label>{w.t('ui.ws.booking.from')}<input type="time" required bind:value={times.start} /></label><label>
						{w.t('ui.ws.booking.until')}<input type="time" required bind:value={times.end} />
					</label>
				</div>{/if}
			<label>{w.t('ui.ws.booking.label')}<input maxlength="200" bind:value={form.label} /></label>
			<div class="booking-row">
				<Button
					class="min-h-11"
					type="submit"
					disabled={pending || !availabilityOverrideInput.safeParse(input).success}
				>
					{w.t('ui.ws.booking.save')}
				</Button><Button class="min-h-11" variant="outline" type="button" onclick={() => (show = false)}>
					{w.t('ui.ws.cancel')}
				</Button>
			</div>
		</form>{/if}
	<ul class="divide-y">
		{#each model.overrides as row (row.id)}<li class="booking-row py-2">
				<span class="min-w-0 flex-1">
					{row.label || w.t('ui.ws.booking.' + row.kind)}<small class="block">
						{row.startsOn} – {row.endsOn} · {model.staff.find((s) => s.userId === row.userId)?.displayName ??
							w.t(row.userId ? 'ui.ws.booking.my_schedule' : 'ui.ws.booking.whole_practice')}
					</small>
				</span>{#if model.manage || row.userId === w.session.user?.id}<Button
						variant="ghost"
						class="min-h-11"
						onclick={() => model.act(() => model.repo.removeOverride(row.id))}
					>
						{w.t('ui.ws.booking.remove')}
					</Button>{/if}
			</li>{/each}
	</ul>
	{#if model.manage}<details>
			<summary>{w.t('ui.ws.booking.holidays')}</summary>
			<div class="booking-fields">
				<label>
					{w.t('ui.ws.booking.canton')}<select bind:value={holiday.canton}>
						{#each bookingCantons as c (c)}<option value={c}>{c}</option>{/each}
					</select>
				</label><label>
					{w.t('ui.ws.booking.year')}<input type="number" min="1900" max="2199" bind:value={holiday.year} />
				</label>
			</div>
			<Button
				variant="outline"
				class="my-2 min-h-11"
				disabled={!(holiday.year >= 1900 && holiday.year <= 2199)}
				onclick={() => (holiday.preview = true)}
			>
				{w.t('ui.ws.booking.preview_holidays')}
			</Button>
			{#if holiday.preview && holiday.year >= 1900 && holiday.year <= 2199}<ul>
					{#each swissPublicHolidays(holiday.canton, holiday.year) as h (h.date)}<li>{h.date} · {h.label}</li>{/each}
				</ul>
				<Button
					class="mt-2 min-h-11"
					disabled={model.busy}
					onclick={() => model.act(() => model.repo.importHolidays(holiday.canton, holiday.year))}
				>
					{w.t('ui.ws.booking.import_holidays')}
				</Button>{/if}
		</details>{/if}
</div>
<Dialog.Root
	open={conflicts.length > 0}
	onOpenChange={(open) => {
		if (!open) conflicts = [];
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto" closeLabel={w.t('ui.ws.close')}>
		<Dialog.Header>
			<Dialog.Title>{w.t('ui.ws.booking.conflict_title')}</Dialog.Title><Dialog.Description>
				{w.t('ui.ws.booking.conflict_text')}
			</Dialog.Description>
		</Dialog.Header>
		<ul>
			{#each conflicts as c (c.appointmentId)}<li>
					<a class="block min-h-11 content-center underline" href={href('/calendar?appointment=' + c.appointmentId)}>
						{w.i18n.format(new Date(c.startsAt), { dateStyle: 'medium', timeStyle: 'short' })} · {c.patientName}
					</a>
				</li>{/each}
		</ul>
		<Dialog.Footer>
			<Button class="min-h-11" variant="outline" onclick={() => (conflicts = [])}>{w.t('ui.ws.cancel')}</Button><Button
				class="min-h-11"
				disabled={pending}
				onclick={() => save(true)}
			>
				{w.t('ui.ws.booking.confirm_conflict')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
