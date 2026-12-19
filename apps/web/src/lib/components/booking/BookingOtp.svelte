<script lang="ts">
	import { onMount } from 'svelte';
	import type { BookingJourney } from '#lib/features/booking/journey.svelte';
	let { model: m }: { model: BookingJourney } = $props();
	let now = $state(Date.now());
	let code = $state('');
	const seconds = $derived(m.hold ? Math.max(0, Math.ceil((Date.parse(m.hold.expiresAt) - now) / 1000)) : 0);
	const resend = $derived(Math.max(0, Math.ceil((m.resendAt - now) / 1000)));
	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});
</script>

{#if m.expired || !seconds}<p>{m.lang.t('ui.ws.booking.hold_expired')}</p>
	<button type="button" onclick={() => m.dates()}>{m.lang.t('ui.ws.booking.choose_again')}</button>{:else}
	<form
		class="booking-form"
		onsubmit={(e) => {
			e.preventDefault();
			void m.confirm(code);
		}}
	>
		<p>{m.lang.t('ui.ws.booking.code_sent', { email: m.email })}</p>
		<p role="timer">
			{m.lang.t('ui.ws.booking.held_for')}
			{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
		</p>
		<label>
			{m.lang.t('ui.ws.booking.code')}<input
				type="text"
				name="code"
				required
				inputmode="numeric"
				autocomplete="one-time-code"
				aria-invalid={m.invalidCode}
				aria-describedby={m.invalidCode ? 'booking-code-error' : undefined}
				oninput={() => {
					if (m.invalidCode) m.clearError();
				}}
				pattern={'[0-9]{6}'}
				maxlength="6"
				bind:value={code}
			/>
		</label>
		{#if m.invalidCode}
			<p id="booking-code-error" role="alert">{m.error}</p>
		{/if}
		<button type="submit" class="primary" disabled={m.busy}>
			{m.lang.t('ui.ws.booking.confirm_booking')}
		</button><button type="button" disabled={m.busy || resend > 0} onclick={() => m.resend()}>
			{m.lang.t('ui.ws.booking.resend')}{resend ? ' (' + resend + ' s)' : ''}
		</button>
	</form>{/if}
