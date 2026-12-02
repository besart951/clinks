<script lang="ts">
	import { page } from '$app/state';
	import { isMediaScope, mediaPermission } from '@clinks/domain/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import EditorialWorkspace from '#lib/components/media/EditorialWorkspace.svelte';
	const w = useWorkspace();
	const scope = $derived(page.params.scope);
</script>

<svelte:head><title>{w.t('ui.ws.editorial.contents')} · CLinks</title></svelte:head>
{#if isMediaScope(scope) && w.session.hasModule(scope) && (w.session.can(mediaPermission(scope, 'edit')) || w.session.can(mediaPermission(scope, 'publish')))}
	{#key [w.session.tenantId, w.session.user?.id, scope].join('/')}<EditorialWorkspace {scope} />{/key}
{:else}<Forbidden />{/if}
