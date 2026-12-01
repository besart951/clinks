<script lang="ts">
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const lang = new PublicBookingLocale();
</script>

<main class="mx-auto max-w-xl p-6">
	<h1 class="text-2xl font-semibold">{lang.t('ui.ws.guest_sign.screen_clear')}</h1>
</main>
