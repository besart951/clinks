<script lang="ts">
	import { page } from '$app/state';
	import { isMediaScope, mediaPermission } from '@clinks/domain/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import EditorialWorkspace from '#lib/components/media/EditorialWorkspace.svelte';
	const workspace = useWorkspace();
	const scope = $derived(page.params.scope);
</script>

<svelte:head><title>{workspace.t('ui.ws.editorial.contents')} · CLinks</title></svelte:head>
{#if isMediaScope(scope) && workspace.session.hasModule(scope) && (workspace.session.can(mediaPermission(scope, 'edit')) || workspace.session.can(mediaPermission(scope, 'publish')))}
	{#key [workspace.session.tenantId, workspace.session.user?.id, scope].join('/')}<EditorialWorkspace {scope} />{/key}
{:else}<Forbidden />{/if}
