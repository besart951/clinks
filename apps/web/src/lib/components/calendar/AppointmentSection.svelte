<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	/**
	 * One flat part of the appointment form: a fieldset named by its heading, with room on the right for a fact or a
	 * quick action. The legend names the group for assistive technology; the visible heading repeats it beside `aside`.
	 */
	let {
		heading,
		icon: Icon,
		aside,
		children,
	}: { heading: string; icon: Component<{ class?: string }>; aside?: Snippet; children: Snippet } = $props();
</script>

<fieldset class="grid min-w-0 gap-3 py-5">
	<legend class="sr-only">{heading}</legend>
	<div class="flex min-h-7 flex-wrap items-center justify-between gap-2">
		<span
			class="text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wider uppercase"
			aria-hidden="true"
		>
			<Icon class="size-4" />{heading}
		</span>
		{#if aside}{@render aside()}{/if}
	</div>
	{@render children()}
</fieldset>
