<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { newId } from '@clinks/domain/ids';
	import { minutesToTime, timeToMinutes } from '@clinks/domain/dates';
	import { availabilityWeekInput, type AvailabilityRuleInput } from '@clinks/contracts/booking-admin';
	import type { BookingPractice } from '#lib/features/booking/practice.svelte';
	let { model }: { model: BookingPractice } = $props();
	const w = $derived(model.workspace);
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
		return new Intl.DateTimeFormat(w.i18n.locale, { weekday: 'long', timeZone: 'UTC' }).format(
			new Date(Date.UTC(2024, 0, day)),
		);
	}
</script>

<form
	class="booking-form"
	onsubmit={(e) => {
		e.preventDefault();
		if (valid) void model.act(() => model.repo.saveRules(model.selectedUser, $state.snapshot(rules)));
	}}
>
	{#if model.manage}<label>
			{w.t('ui.ws.booking.schedule_for')}<select
				value={model.selected}
				onchange={(e) => void model.choose(e.currentTarget.value)}
			>
				<option value="me">
					{w.t('ui.ws.booking.my_schedule')}
				</option>{#each model.staff.filter((p) => p.userId !== w.session.user?.id) as staff (staff.userId)}<option
						value={staff.userId}
					>
						{staff.displayName}
					</option>{/each}
			</select>
		</label>{/if}
	{#each [1, 2, 3, 4, 5, 6, 7] as weekday (weekday)}<fieldset class="min-w-0 border-t py-2">
			<legend>{name(weekday)}</legend>
			{#each rows.filter((r) => r.weekday === weekday) as r (r.key)}<div class="booking-fields my-2 items-end">
					<label>{w.t('ui.ws.booking.from')}<input required type="time" bind:value={r.start} /></label><label>
						{w.t('ui.ws.booking.until')}<input required type="time" bind:value={r.end} />
					</label><Button
						type="button"
						class="min-h-11"
						variant="ghost"
						onclick={() => (rows = rows.filter((x) => x.key !== r.key))}
					>
						{w.t('ui.ws.booking.remove_block')}
					</Button>
				</div>{/each}
			<div class="booking-row">
				<Button type="button" class="min-h-11" variant="outline" onclick={() => add(weekday)}>
					{w.t('ui.ws.booking.add_block')}
				</Button>{#if rows.some((r) => r.weekday === weekday)}<Button
						type="button"
						class="min-h-11"
						variant="ghost"
						onclick={() => weekdays(weekday)}
					>
						{w.t('ui.ws.booking.copy_weekdays')}
					</Button>{/if}
			</div>
		</fieldset>{/each}
	{#if !valid}<p role="alert" class="text-destructive">{w.t('ui.ws.booking.overlap')}</p>{/if}
	<Button type="submit" class="min-h-11 justify-self-start" disabled={!valid || model.busy}>
		{w.t('ui.ws.booking.save')}
	</Button>
</form>
