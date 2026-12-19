<script lang="ts">
	import { page } from '$app/state';
	import { catalogContext } from '@clinks/contracts/media-catalog';
	import CatalogPage from '#lib/components/media/CatalogPage.svelte';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	const context = $derived(catalogContext.safeParse(page.params));
	const lang = useMediaLanguage();
</script>

{#if context.success}{#key context.data.tenantId + '/' + context.data.scope}<CatalogPage
			{...context.data}
		/>{/key}{:else}<p role="alert">
		{lang.t('ui.ws.videos.unavailable')}
	</p>{/if}
