<!-- One filter in the FilterBar panel: a visible label above its control. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { label, children }: { label: string; children: Snippet } = $props();
	const id = $props.id();
</script>

<div class="grid gap-1.5" role="group" aria-labelledby={id}>
	<span {id} class="text-muted-foreground text-xs font-medium">{label}</span>
	{@render children()}
</div>
