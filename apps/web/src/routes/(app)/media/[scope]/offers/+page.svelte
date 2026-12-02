<script lang="ts">
	import { page } from '$app/state';
	import { isMediaScope, mediaPermission } from '@clinks/domain/media';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import OfferManager from '#lib/components/media/OfferManager.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	const w = useWorkspace(),
		scope = $derived(page.params.scope);
</script>

<svelte:head><title>{w.t('ui.ws.offers.title')} · CLinks</title></svelte:head>
{#if isMediaScope(scope) && w.session.hasModule(scope) && w.session.can(mediaPermission(scope, 'sell'))}
	{#key [w.session.tenantId, w.session.user?.id, scope].join('/')}<OfferManager {scope} />{/key}
{:else}<Forbidden />{/if}
