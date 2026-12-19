<script lang="ts">
	import { insightAccess } from '#lib/features/insights/access';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import InsightsPage from '#lib/components/insights/InsightsPage.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const access = $derived(insightAccess(workspace.session));
</script>

<svelte:head><title>{workspace.t('ui.ws.insights.title')} · CLinks</title></svelte:head>

{#if access.available}
	{#key [workspace.session.tenantId, workspace.session.user?.id, ...Object.values(access)].join(':')}
		{#if workspace.sync && !workspace.sync.lastSyncedAt}
			<h1 class="text-lg font-semibold">{workspace.t('ui.ws.insights.title')}</h1>
			<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.initial_sync')}</p>
		{:else}
			<InsightsPage />
		{/if}
	{/key}
{:else}
	<Forbidden />
{/if}
