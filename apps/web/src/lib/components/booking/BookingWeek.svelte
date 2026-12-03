<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { newId } from '@clinks/domain/ids';
	import { minutesToTime, timeToMinutes } from '@clinks/domain/dates';
	import { availabilityWeekInput, type AvailabilityRuleInput } from '@clinks/contracts/booking-admin';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: BookingPractice } = $props();
	const workspace = $derived(model.workspace);
	const uid = $props.id();
	function edit(r: AvailabilityRuleInput) {
		return {
			...r,
			key: newId(),
			start: minutesToTime(r.startMinute),
			end: r.endMinute === 1440 ? '00:00' : minutesToTime(r.endMinute),
		};
	}
	function initialRows() {
		return model.rules.map(edit);
	}
	let rows = $state(initialRows());
	const rules = $derived(
		rows.map(({ weekday, start, end, validFrom, validUntil, bookableOnline }) => ({
			weekday,
			startMinute: timeToMinutes(start),
			endMinute: end === '00:00' ? 1440 : timeToMinutes(end),
			validFrom,
			validUntil,
			bookableOnline,
		})),
	);
	const valid = $derived(availabilityWeekInput.safeParse({ rules }).success);
	function add(weekday: number) {
		const day = rules.filter((r) => r.weekday === weekday);
		const start = day.length ? Math.min(1380, Math.max(...day.map((r) => r.endMinute)) + 60) : 480;
		rows.push(
			edit({
				weekday,
				startMinute: start,
				endMinute: Math.min(start + 240, 1440),
				validFrom: null,
				validUntil: null,
				bookableOnline: true,
			}),
		);
	}
	function weekdays(weekday: number) {
		const source = rules.filter((r) => r.weekday === weekday);
		rows = [
			...rows.filter((r) => r.weekday > 5),
			...Array.from({ length: 5 }, (_, i) => source.map((r) => edit({ ...r, weekday: i + 1 }))).flat(),
		];
	}
	function name(day: number) {
		return new Intl.DateTimeFormat(workspace.i18n.locale, { weekday: 'long', timeZone: 'UTC' }).format(
			new Date(Date.UTC(2024, 0, day)),
		);
	}
</script>

<form
	class="grid min-w-0 gap-4"
	onsubmit={(e) => {
		e.preventDefault();
		if (valid) void model.act(() => model.repo.saveRules(model.selectedUser, $state.snapshot(rules)));
	}}
>
	{#if model.manage}
		<FormField id="{uid}-for" label={workspace.t('ui.ws.booking.schedule_for')} class="sm:max-w-sm">
			<Choice
				id="{uid}-for"
				value={model.selected}
				options={[
					{ value: 'me', label: workspace.t('ui.ws.booking.my_schedule') },
					...model.staff
						.filter((p) => p.userId !== workspace.session.user?.id)
						.map((staff) => ({ value: staff.userId, label: staff.displayName })),
				]}
				onchange={(value) => void model.choose(value)}
			/>
		</FormField>
	{/if}
	<div class="divide-y rounded-lg border">
		{#each [1, 2, 3, 4, 5, 6, 7] as weekday (weekday)}<fieldset class="grid min-w-0 gap-2 px-3 py-3">
				<legend class="sr-only">{name(weekday)}</legend>
				<p class="text-sm font-medium" aria-hidden="true">{name(weekday)}</p>
				{#each rows.filter((r) => r.weekday === weekday) as r (r.key)}<div
						class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:max-w-md"
					>
						<FormField id="{uid}-{r.key}-from" label={workspace.t('ui.ws.booking.from')}>
							<Input id="{uid}-{r.key}-from" required type="time" bind:value={r.start} />
						</FormField>
						<FormField id="{uid}-{r.key}-until" label={workspace.t('ui.ws.booking.until')}>
							<Input id="{uid}-{r.key}-until" required type="time" bind:value={r.end} />
						</FormField>
						<Button type="button" variant="ghost" onclick={() => (rows = rows.filter((x) => x.key !== r.key))}>
							{workspace.t('ui.ws.booking.remove_block')}
						</Button>
					</div>{/each}
				<div class="flex flex-wrap gap-2">
					<Button type="button" size="sm" variant="outline" onclick={() => add(weekday)}>
						{workspace.t('ui.ws.booking.add_block')}
					</Button>{#if rows.some((r) => r.weekday === weekday)}<Button
							type="button"
							size="sm"
							variant="ghost"
							onclick={() => weekdays(weekday)}
						>
							{workspace.t('ui.ws.booking.copy_weekdays')}
						</Button>{/if}
				</div>
			</fieldset>{/each}
	</div>
	{#if !valid}<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.booking.overlap')}</p>{/if}
	<Button type="submit" class="justify-self-start" disabled={!valid || model.busy}>
		{workspace.t('ui.ws.booking.save')}
	</Button>
</form>
