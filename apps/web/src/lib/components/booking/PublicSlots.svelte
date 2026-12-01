<script lang="ts">
	import SlotCalendar from './SlotCalendar.svelte';
	import type { BookingJourney } from '#lib/features/booking/journey.svelte';
	import { slotKey } from '#lib/features/booking/slot-picker.svelte';
	let { model: m }: { model: BookingJourney } = $props();
	const modes = ['single', 'series', 'cart'] as const;
</script>

{#if m.type?.allowSeries}<fieldset>
		<legend>{m.lang.t('ui.ws.booking.series_choice')}</legend>
		<div class="booking-row">
			{#each modes as mode (mode)}<label class="check">
					<input
						type="radio"
						name="series-mode"
						checked={m.mode === mode}
						onchange={() => m.changeMode(mode)}
					/>{m.lang.t('ui.ws.booking.mode.' + mode)}
				</label>{/each}
		</div>
	</fieldset>{/if}
{#if m.mode === 'series'}<div class="booking-fields">
		<label>
			{m.lang.t('ui.ws.booking.rhythm')}<select bind:value={m.rhythm} onchange={() => m.changeMode('series')}>
				<option value="weekly">{m.lang.t('ui.ws.booking.weekly')}</option><option value="biweekly">
					{m.lang.t('ui.ws.booking.biweekly')}
				</option>
			</select>
		</label><label>
			{m.lang.t('ui.ws.booking.series_count')}<select bind:value={m.count} onchange={() => m.changeMode('series')}>
				{#each Array((m.type?.maxSeriesCount ?? 2) - 1) as _, i (i)}<option value={i + 2}>{i + 2}</option>{/each}
			</select>
		</label>
	</div>{/if}
{#if m.picker}<SlotCalendar picker={m.picker} lang={m.lang} onpick={(slot) => m.pick(slot)} />{/if}
{#each m.suggestions.filter((s) => s.alternative && !m.chosen.some((c) => slotKey(c) === slotKey(s.slot))) as s (s.requestedDate)}<button
		type="button"
		class="text-emerald-800"
		onclick={() => m.chosen.push(s.slot)}
	>
		{m.lang.t('ui.ws.booking.alternative')} · {m.lang.day(s.slot.startsAt)}
		{m.lang.time(s.slot.startsAt)}
	</button>{/each}
{#if m.chosen.length}<ul>
		{#each m.chosen as s (slotKey(s))}<li class="booking-row">
				{m.lang.day(s.startsAt)} · {m.lang.time(s.startsAt)} – {m.lang.time(s.endsAt)}{#if m.mode === 'cart'}<button
						type="button"
						onclick={() => (m.chosen = m.chosen.filter((c) => slotKey(c) !== slotKey(s)))}
					>
						{m.lang.t('ui.ws.booking.remove')}
					</button>{/if}
			</li>{/each}
	</ul>{/if}
<button class="primary" type="button" disabled={m.busy || !m.canContinue} onclick={() => (m.step = 3)}>
	{m.lang.t('ui.ws.booking.continue')}
</button>
