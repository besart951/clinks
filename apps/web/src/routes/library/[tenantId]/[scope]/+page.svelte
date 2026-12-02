<script lang="ts">
	import { page } from '$app/state';
	import { catalogContext } from '@clinks/contracts/media-catalog';
	import Component from '#lib/components/media/CatalogPage.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	const context = $derived(catalogContext.safeParse(page.params));
	const lang = new PublicBookingLocale();
</script>

{#if context.success}<Component tenantId={context.data.tenantId} scope={context.data.scope} />{:else}<p role="alert">
		{lang.t('ui.ws.videos.unavailable')}
	</p>{/if}
