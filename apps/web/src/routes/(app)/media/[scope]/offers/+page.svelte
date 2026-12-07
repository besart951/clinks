<script lang="ts">
	import { page } from '$app/state';
	import { isMediaScope, mediaPermission } from '@clinks/domain/media';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import OfferManager from '#lib/components/media/OfferManager.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	const workspace = useWorkspace(),
		scope = $derived(page.params.scope);
</script>

<svelte:head>
	<title>{workspace.t('ui.ws.media.nav.offers')} · {workspace.t('ui.ws.nav.media')} · CLinks</title>
</svelte:head>
{#if isMediaScope(scope) && workspace.session.hasModule(scope) && workspace.session.can(mediaPermission(scope, 'sell'))}
	{#key [workspace.session.tenantId, workspace.session.user?.id, scope].join('/')}<OfferManager {scope} />{/key}
{:else}<Forbidden />{/if}
