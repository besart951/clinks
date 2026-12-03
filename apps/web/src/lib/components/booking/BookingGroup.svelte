<script lang="ts">
	import type { Snippet } from 'svelte';

	/** One named group of booking settings, divided from the next by a line. */
	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<fieldset class="grid min-w-0 gap-3 border-b pb-6 last-of-type:border-b-0">
	<legend class="mb-3 text-[15px] font-semibold">{title}</legend>
	{@render children()}
</fieldset>
