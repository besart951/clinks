<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Snippet } from 'svelte';

	let {
		value,
		label,
		margin = 1,
		class: className = 'size-24 bg-white p-1',
		children,
	}: {
		value: string;
		label: string;
		margin?: number;
		class?: string;
		children?: Snippet;
	} = $props();
	const workspace = useWorkspace();
	const image = $derived(workspace.platform.qr.preview(value, margin));
</script>

<!-- Change the image and its optional overlay together. Never display an older
     link or payment code while the next image is being generated. -->
<div class={className}>
	{#key image}
		{#await image then url}
			<img src={url} alt={label} width="96" height="96" class="size-full" />
			{@render children?.()}
		{:catch}
			<span role="alert" class="text-destructive text-xs">{workspace.t('error.internal')}</span>
		{/await}
	{/key}
</div>
