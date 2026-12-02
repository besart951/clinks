<script lang="ts">
	import { page } from '$app/state';
	import { catalogContext } from '@clinks/contracts/media-catalog';
	import CatalogPage from '#lib/components/media/CatalogPage.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const context = $derived(catalogContext.safeParse(page.params));
	const lang = new PublicBookingLocale();
</script>

{#if context.success}{#key context.data.tenantId + '/' + context.data.scope}<CatalogPage
			{...context.data}
		/>{/key}{:else}<p role="alert">
		{lang.t('ui.ws.videos.unavailable')}
	</p>{/if}
