<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';

	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const lang = new PublicBookingLocale();
</script>

<main class="mobile-page grid min-h-dvh grid-cols-1 place-items-center bg-background p-4" lang={lang.locale}>
	<h1
		class="mobile-panel grid w-full max-w-md gap-3 rounded-(--detail-radius) border bg-card p-5 text-xl leading-snug font-semibold wrap-anywhere"
	>
		<CircleCheck class="size-6 text-success" aria-hidden="true" />{lang.t('ui.ws.guest_sign.screen_clear')}
	</h1>
</main>
