<script lang="ts">
	import { onMount } from 'svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import { mediaHome } from '#lib/features/media/access';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	// «Medien» in the navigation opens the first contents or offers page the role may use.
	const workspace = useWorkspace();
	const home = $derived(mediaHome(workspace.session));
	onMount(() => {
		if (home) void navigate(home, { replace: true });
	});
</script>

<svelte:head><title>{workspace.t('ui.ws.nav.media')} · CLinks</title></svelte:head>
{#if !home}<Forbidden />{/if}
