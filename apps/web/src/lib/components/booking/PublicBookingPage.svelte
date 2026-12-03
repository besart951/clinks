<script lang="ts">
	import type { PublicBookingFactory } from '#lib/data/public-booking';
	import { onMount } from 'svelte';
	import { buildAppointmentIcs } from '@clinks/domain/ics';
	import { BookingJourney } from '#lib/features/booking/journey.svelte';
	import PublicSlots from './PublicSlots.svelte';
	import BookingPatientForm from './BookingPatientForm.svelte';
	import BookingOtp from './BookingOtp.svelte';
	import { saveWebFile } from '#lib/platform/save-file';
	import './guest.css';
	import './guest-form.css';
	let {
		route,
		repository,
		embed = false,
	}: { repository: PublicBookingFactory; route: { key: string; query: URLSearchParams }; embed?: boolean } = $props();
	function create() {
		return new BookingJourney(route.key, route.query, repository);
	}
	const m = create();
	let summaryOpen = $state(false);
	onMount(() => {
		summaryOpen = window.matchMedia('(min-width: 48rem)').matches;
		void m.load();
	});
	function calendar() {
		if (!m.receipt || !m.info) return;
		const content = buildAppointmentIcs(
			m.receipt.appointments.map((a) => ({
				id: a.appointmentId,
				startsAt: a.startsAt,
				endsAt: a.endsAt,
				title: m.type?.name ?? m.info!.practice.name,
				sequence: 0,
				location: address,
			})),
			'REQUEST',
			new Date().toISOString(),
		);
		saveWebFile(new Blob([content], { type: 'text/calendar;charset=utf-8' }), 'appointments.ics');
	}
	const address = $derived(
		m.info
			? [
					m.info.practice.address.street + ' ' + m.info.practice.address.houseNumber,
					m.info.practice.address.zip + ' ' + m.info.practice.address.city,
				].join(', ')
			: '',
	);
</script>

<main class="booking-guest" class:embed lang={m.lang.locale}>
	<header class="guest-head" style:border-bottom-color={m.info?.practice.brandColor}>
		<div>
			{#if m.info?.practice.logoDataUrl}<img
					src={m.info.practice.logoDataUrl}
					alt=""
					class="mb-2 max-h-14 max-w-full"
				/>{/if}
			<p>{m.info?.practice.name ?? 'CLinks'}</p>
			<h1>{m.lang.t('ui.ws.booking.title')}</h1>
			{#if m.info?.mediaCatalogUrl}<a
					class="underline"
					href={m.info.mediaCatalogUrl}
					target={embed ? '_blank' : undefined}
					rel="noopener noreferrer"
				>
					{m.lang.t('ui.ws.videos.library')}
				</a>{/if}
		</div>
		<select aria-label={m.lang.t('ui.ws.booking.language')} bind:value={m.lang.locale}>
			<option value="de-CH">Deutsch</option><option value="en-US">English</option>
		</select>
	</header>
	{#if m.error}<p role="alert">{m.error}</p>
		{#if !m.info}<button type="button" onclick={() => m.load()}>{m.lang.t('ui.ws.booking.retry')}</button>{/if}{/if}
	{#if !m.info}{#if m.busy}<p role="status">{m.lang.t('ui.ws.booking.loading')}</p>{/if}
	{:else if m.receipt}<section class="booking-form">
			<h2>{m.lang.t(m.receipt.approvalMode === 'instant' ? 'ui.ws.booking.confirmed' : 'ui.ws.booking.pending')}</h2>
			<ul>
				{#each m.receipt.appointments as a (a.appointmentId)}<li>
						{m.lang.day(a.startsAt)} · {m.lang.time(a.startsAt)} – {m.lang.time(a.endsAt)}
					</li>{/each}
			</ul>
			<p>{address}</p>
			{#if m.info.practice.phone}<a href={'tel:' + m.info.practice.phone}>{m.info.practice.phone}</a>{/if}
			<button type="button" onclick={calendar}>{m.lang.t('ui.ws.booking.ics')}</button><a
				href={m.receipt.manageUrl}
				target={embed ? '_blank' : undefined}
				rel="noopener"
			>
				{m.lang.t('ui.ws.booking.manage')}
			</a>{#if m.receipt.contractSignUrl}<a
					class="primary"
					href={m.receipt.contractSignUrl}
					target={embed ? '_blank' : undefined}
					rel="noopener"
				>
					{m.lang.t('ui.ws.booking.sign_now')}
				</a>{/if}
		</section>
	{:else}<div class="guest-content">
			<section class="booking-form">
				<p>{m.lang.t('ui.ws.booking.step', { step: m.step, total: 4 })}</p>
				<h2>
					{m.lang.t(
						[
							'ui.ws.booking.treatment',
							'ui.ws.booking.choose_time',
							'ui.ws.booking.your_details',
							'ui.ws.booking.verify_email',
						][m.step - 1],
					)}
				</h2>
				{#if m.step === 1}{#if m.info.practice.introText}<p>{m.info.practice.introText}</p>{/if}
					<fieldset>
						<legend>{m.lang.t('ui.ws.booking.treatment')}</legend>{#each m.info.bookingTypes as type (type.id)}<label
								class="treatment"
							>
								<input
									type="radio"
									name="treatment"
									checked={m.typeId === type.id}
									onchange={() => m.changeType(type.id)}
								/><span>
									<strong>{type.name}</strong><small>
										{type.durationMinutes}
										{m.lang.t('ui.ws.booking.minutes')}{type.allowSeries
											? ' · ' + m.lang.t('ui.ws.booking.series')
											: ''}
									</small>{type.description}
								</span>
							</label>{/each}
					</fieldset>
					{#if m.staffList.length > 1}<label>
							{m.lang.t('ui.ws.booking.schedule_for')}<select bind:value={m.staff}>
								<option value="">
									{m.lang.t('ui.ws.booking.any_staff')}
								</option>{#each m.staffList as staff (staff.userId)}<option value={staff.userId}>
										{staff.displayName}
										{staff.jobTitle ? '· ' + staff.jobTitle : ''}
									</option>{/each}
							</select>
						</label>{/if}
					<button class="primary" type="button" disabled={!m.type} onclick={() => m.dates()}>
						{m.lang.t('ui.ws.booking.continue')}
					</button>
				{:else if m.step === 2}<PublicSlots model={m} />{:else if m.step === 3}<BookingPatientForm
						model={m}
					/>{:else}<BookingOtp model={m} />{/if}
			</section>
			<aside>
				<details bind:open={summaryOpen}>
					<summary>{m.lang.t('ui.ws.booking.summary')}</summary>
					<p>{m.type?.name}</p>
					<p>{m.staffList.find((s) => s.userId === m.staff)?.displayName ?? m.lang.t('ui.ws.booking.any_staff')}</p>
					{#if m.step === 2 || m.step === 3}<button
							type="button"
							onclick={() => {
								m.step = 1;
								m.error = '';
							}}
						>
							{m.lang.t('ui.ws.edit')}
						</button>{/if}
					<ul>
						{#each m.chosen as s (s.assigneeId + s.startsAt)}<li>
								{m.lang.day(s.startsAt, { day: 'numeric', month: 'short' })} · {m.lang.time(s.startsAt)}
							</li>{/each}
					</ul>
					<p>{address}</p>
					{#if m.info.practice.phone}<a href={'tel:' + m.info.practice.phone}>{m.info.practice.phone}</a>{/if}
				</details>
			</aside>
		</div>{/if}
</main>
