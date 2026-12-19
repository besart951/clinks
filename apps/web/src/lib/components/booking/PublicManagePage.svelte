<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';

	import { onMount, tick } from 'svelte';
	import { publicBookingRepository } from '#lib/data/public-booking-adapter';
	import type { PublicBookingRepository } from '#lib/data/public-booking';
	import { bookingNotice } from '#lib/features/booking/booking-notice';
	import type { ManageBooking } from '@clinks/contracts/booking';
	import type { PublicTimeSlot } from '@clinks/domain/booking';
	import { SlotPicker } from '#lib/features/booking/slot-picker.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import SlotCalendar from './SlotCalendar.svelte';
	import './guest.css';
	import './guest-form.css';
	let { token }: { token: string } = $props();
	const lang = new PublicBookingLocale();
	let repo: PublicBookingRepository;
	let data = $state<ManageBooking | null>(null);
	let active = $state<ManageBooking['appointments'][number] | null>(null);
	let slot = $state<PublicTimeSlot | null>(null);
	let picker = $state<SlotPicker | null>(null);
	let failure = $state.raw<unknown>(null);
	let error = $derived(bookingNotice(failure, lang.t));
	let notice = $state('');
	let busy = $state(false);
	let series = $state(false);
	let dialog: HTMLDialogElement;
	async function run(action: () => Promise<void>) {
		if (busy) return;
		failure = null;
		busy = true;
		try {
			await action();
		} catch (e) {
			failure = e;
		} finally {
			busy = false;
		}
	}
	async function refresh() {
		data = await repo.manage(token);
	}
	onMount(() => {
		void run(async () => {
			repo = await publicBookingRepository({ t: lang.t, locale: () => lang.locale });
			await refresh();
		});
	});
	async function choose(a: ManageBooking['appointments'][number]) {
		active = a;
		slot = null;
		notice = '';
		if (data) {
			picker = new SlotPicker(repo, { key: data.slugOrToken, typeId: data.typeId }, lang.t);
			await picker.load();
		}
	}
	async function askCancel(a: ManageBooking['appointments'][number]) {
		active = a;
		picker = null;
		series = false;
		notice = '';
		await tick();
		dialog.showModal();
	}
	async function cancel() {
		if (!active) return;
		const target = active;
		await run(async () => {
			await repo.cancel(token, series ? undefined : target.appointmentId);
			dialog.close();
			active = null;
			await refresh();
			notice = 'ui.ws.booking.cancel_done';
		});
	}
	async function move() {
		if (!slot || !active) return;
		const id = active.appointmentId;
		const { assigneeId, startsAt } = slot;
		await run(async () => {
			await repo.reschedule(token, id, { assigneeId, startsAt });
			picker = null;
			active = null;
			slot = null;
			await refresh();
			notice = 'ui.ws.booking.move_done';
		});
	}
</script>

<main class="booking-guest" lang={lang.locale}>
	<header class="guest-head">
		<div>
			<p>{data?.practiceName}</p>
			<h1>{lang.t('ui.ws.booking.manage')}</h1>
		</div>
		<select aria-label={lang.t('ui.ws.booking.language')} bind:value={lang.locale}>
			<option value="de-CH">Deutsch</option><option value="en-US">English</option>
		</select>
	</header>
	{#if error}<p role="alert">{error}</p>{/if}{#if notice}<p role="status">
			{lang.t(notice)}
		</p>{/if}{#if !data && busy}<p role="status">
			{lang.t('ui.ws.booking.loading')}
		</p>{/if}
	{#if data}<div class="booking-form">
			{#each data.appointments as a (a.appointmentId)}<article class="guest-panel grid grid-cols-1 gap-2">
					<h2 class="booking-heading">
						<CalendarDays class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" /><span
							class="min-w-0 flex-1"
						>
							{lang.day(a.startsAt)} <span class="inline-block">· {lang.time(a.startsAt)} – {lang.time(a.endsAt)}</span>
						</span>
					</h2>
					<p>{lang.t('ui.ws.booking.status.' + a.status)}</p>
					{#if a.status !== 'cancelled'}<p>
							{lang.t('ui.ws.booking.cutoff_at')}
							{lang.day(a.cutoffAt, { dateStyle: 'medium', timeStyle: 'short' })}
						</p>
						<div class="booking-row">
							<button type="button" disabled={!a.canSelfManage || busy} onclick={() => choose(a)}>
								{lang.t('ui.ws.booking.reschedule')}
							</button><button type="button" disabled={!a.canSelfManage || busy} onclick={() => askCancel(a)}>
								{lang.t('ui.ws.booking.cancel_booking')}
							</button>
						</div>
						{#if !a.canSelfManage}<p>
								{lang.t('ui.ws.booking.cutoff')}
								{#if data.phone}<a href={'tel:' + data.phone}>{data.phone}</a>{/if}
							</p>{/if}{/if}
				</article>{/each}
			{#if picker && active}<section class="booking-form">
					<h2>{lang.t('ui.ws.booking.reschedule')}</h2>
					<SlotCalendar {picker} {lang} onpick={(s) => (slot = s)} />{#if slot}<p>
							{lang.t('ui.ws.booking.previous')} · {lang.day(active.startsAt, {
								dateStyle: 'medium',
								timeStyle: 'short',
							})}
						</p>
						<p>
							{lang.t('ui.ws.booking.replacement')} · {lang.day(slot.startsAt, {
								dateStyle: 'medium',
								timeStyle: 'short',
							})}
						</p>
						<button class="primary" type="button" disabled={busy} onclick={move}>
							{lang.t('ui.ws.booking.confirm_move')}
						</button>{/if}
				</section>{/if}
		</div>{/if}
	<dialog
		bind:this={dialog}
		class="m-auto max-h-[90dvh] w-[min(28rem,calc(100%-1rem))] rounded-xl border bg-background p-4 text-foreground backdrop:bg-black/50"
		aria-labelledby="booking-cancel-title"
	>
		<div class="booking-form">
			<h2 id="booking-cancel-title">{lang.t('ui.ws.booking.cancel_booking')}</h2>
			<p>{lang.t('ui.ws.booking.cancel_confirm')}</p>
			{#if (data?.appointments.filter((a) => a.status !== 'cancelled').length ?? 0) > 1}<label class="check">
					<input type="checkbox" bind:checked={series} />{lang.t('ui.ws.booking.cancel_series')}
				</label>{/if}{#if error}<p role="alert">{error}</p>{/if}
			<div class="booking-row">
				<button type="button" onclick={() => dialog.close()}>{lang.t('ui.ws.booking.keep')}</button><button
					type="button"
					disabled={busy}
					onclick={cancel}
				>
					{lang.t('ui.ws.booking.confirm_cancel')}
				</button>
			</div>
		</div>
	</dialog>
</main>
