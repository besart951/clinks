<script lang="ts">
	import type { Snippet } from 'svelte';
	import { createWorkspace } from '#lib/workspace.svelte';
	import WorkspaceRoot from './WorkspaceRoot.svelte';

	/** Loads the backend this build talks to (the API or the demo) before anything renders. */
	let { children }: { children: Snippet } = $props();
	const starting = createWorkspace();
</script>

{#await starting then workspace}
	<WorkspaceRoot {workspace}>{@render children()}</WorkspaceRoot>
{/await}
