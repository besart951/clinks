<script lang="ts">
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import InsightsPage from '#lib/components/insights/InsightsPage.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
</script>

<svelte:head><title>{workspace.t('ui.ws.insights.title')} · CLinks</title></svelte:head>

{#if workspace.session.can('finance.read') && workspace.session.hasModule('finance')}<InsightsPage />{:else}<Forbidden
	/>{/if}
