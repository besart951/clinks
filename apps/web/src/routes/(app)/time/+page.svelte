<script lang="ts">
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import TimePage from '#lib/components/time/TimePage.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
</script>

{#if workspace.session.can('time.track')}<TimePage />{:else}<Forbidden />{/if}
