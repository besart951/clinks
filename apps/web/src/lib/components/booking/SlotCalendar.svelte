<script lang="ts">
	import { tick } from 'svelte';
	import { isoWeekday, addDays } from '@clinks/domain/dates';
	import type { PublicTimeSlot, DayAvailabilitySummary } from '@clinks/domain/booking';
	import type { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import type { SlotPicker } from '#lib/features/booking/slot-picker.svelte';
	let { picker, lang, onpick }: { picker: SlotPicker; lang: PublicBookingLocale; onpick: (s: PublicTimeSlot) => void } =
		$props();
	const legend = ['good', 'limited', 'closed', 'public_holiday'] as const;
	let root: HTMLElement;
	let times: HTMLElement;
	const periods = ['morning', 'midday', 'evening'] as const;
	const available = (day: DayAvailabilitySummary) => day.slots.length > 0;
	function describe(d: DayAvailabilitySummary) {
		return lang.day(d.date) + ' · ' + lang.t('ui.ws.booking.day.' + d.status, { count: d.slots.length });
	}
	function icon(status: DayAvailabilitySummary['status']) {
		return status === 'good'
			? '●'
			: status === 'limited'
				? '◐'
				: status === 'public_holiday' || status === 'practice_holiday'
					? '◇'
					: '–';
	}
	async function selectDay(date: string) {
		picker.date = date;
		await tick();
		if (matchMedia('(max-width: 640px)').matches)
			times?.scrollIntoView({
				block: 'nearest',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
			});
	}
	function keyNav(e: KeyboardEvent, date: string) {
		const move: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
		if (!move[e.key]) return;
		e.preventDefault();
		let next = addDays(date, move[e.key]);
		while (next.startsWith(picker.month)) {
			const button = root.querySelector<HTMLButtonElement>('button[data-date="' + next + '"]');
			if (button && !button.disabled) {
				button.focus();
				return;
			}
			next = addDays(next, move[e.key]);
		}
	}
</script>

<div class="booking-calendar" bind:this={root}>
	<div class="min-w-0">
		<div class="booking-row justify-between">
			<button type="button" aria-label={lang.t('ui.ws.booking.prev_month')} onclick={() => picker.shift(-1)}>
				‹
			</button><strong aria-live="polite">
				{lang.day(picker.month + '-01', { month: 'long', year: 'numeric' })}
			</strong><button type="button" aria-label={lang.t('ui.ws.booking.next_month')} onclick={() => picker.shift(1)}>
				›
			</button>
		</div>
		{#if picker.loading}<p role="status">{lang.t('ui.ws.booking.loading')}</p>{:else if picker.error}<p role="alert">
				{picker.error}
			</p>
			<button type="button" onclick={() => picker.load()}>{lang.t('ui.ws.booking.retry')}</button>{:else if picker.data}
			<div class="month-days">
				{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<small>{lang.day('2024-01-0' + n, { weekday: 'short' })}</small>{/each}
				{#each Array(isoWeekday(picker.month + '-01') - 1) as _, i (i)}<span></span>{/each}
				{#each picker.data.days as day (day.date)}<button
						type="button"
						data-date={day.date}
						data-status={day.status}
						disabled={!available(day)}
						aria-pressed={day.date === picker.date}
						aria-label={describe(day)}
						title={describe(day)}
						onclick={() => selectDay(day.date)}
						onkeydown={(e) => keyNav(e, day.date)}
					>
						{Number(day.date.slice(-2))}<span aria-hidden="true">{icon(day.status)}</span>
					</button>{/each}
			</div>
			<div class="mt-2 flex flex-wrap gap-x-3 text-xs">
				{#each legend as s (s)}<span>{icon(s)} {lang.t('ui.ws.booking.legend.' + s)}</span>{/each}
			</div>
			<button class="mt-2" type="button" disabled={!picker.data.nextAvailableDate} onclick={() => picker.next()}>
				{lang.t('ui.ws.booking.next_free')}
			</button>{/if}
	</div>
	<div bind:this={times} class="min-w-0" aria-live="polite">
		{#if picker.selected}<h3>{lang.day(picker.date)}</h3>
			{#each periods as period (period)}{@const slots = picker.selected.slots.filter(
					(s) => s.period === period,
				)}{#if slots.length}<h4 class="mt-3">{lang.t('ui.ws.booking.' + period)}</h4>
					<div class="flex flex-wrap gap-1">
						{#each slots as slot (slot.assigneeId + slot.startsAt)}<button type="button" onclick={() => onpick(slot)}>
								{lang.time(slot.startsAt)} – {lang.time(slot.endsAt)}
							</button>{/each}
					</div>{/if}{/each}{:else}<p>{lang.t('ui.ws.booking.choose_day')}</p>{/if}
	</div>
</div>
