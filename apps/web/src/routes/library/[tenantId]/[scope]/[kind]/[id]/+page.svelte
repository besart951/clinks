<script lang="ts">
	import { page } from '$app/state';
	import { catalogItemParam } from '@clinks/contracts/media-catalog';
	import Component from '#lib/components/media/CatalogItem.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const context = $derived(catalogItemParam.safeParse(page.params));
	const lang = new PublicBookingLocale();
</script>

{#if context.success}<Component {...context.data} />{:else}<p role="alert">{lang.t('ui.ws.videos.unavailable')}</p>{/if}
