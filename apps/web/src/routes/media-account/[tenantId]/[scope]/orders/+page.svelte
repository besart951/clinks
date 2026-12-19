<script lang="ts">
	import { page } from '$app/state';
	import { viewerContext } from '@clinks/contracts/media-viewer';
	import OrderHistory from '#lib/components/media/OrderHistory.svelte';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	const ctx = $derived(viewerContext.safeParse(page.params));
	const lang = useMediaLanguage();
</script>

<svelte:head><title>{lang.t('ui.ws.media_orders.title')} · CLinks</title></svelte:head>
{#if ctx.success}{#key ctx.data.tenantId + ctx.data.scope}<OrderHistory ctx={ctx.data} {lang} />{/key}
{:else}<main lang={lang.locale} class="p-6"><p role="alert">{lang.t('error.ws.not_found')}</p></main>{/if}
