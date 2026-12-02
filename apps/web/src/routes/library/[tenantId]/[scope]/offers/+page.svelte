<script lang="ts">
	import { page } from '$app/state';
	import { catalogContext } from '@clinks/contracts/media-catalog';
	import CatalogOffers from '#lib/components/media/CatalogOffers.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const context = $derived(catalogContext.safeParse(page.params));
	const lang = new PublicBookingLocale();
</script>

{#if context.success}{#key context.data.tenantId + '/' + context.data.scope}<CatalogOffers
			ctx={context.data}
		/>{/key}{:else}<p role="alert">
		{lang.t('ui.ws.videos.unavailable')}
	</p>{/if}
