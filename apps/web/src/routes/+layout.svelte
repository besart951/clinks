<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import WorkspaceShell from '#lib/components/shell/WorkspaceShell.svelte';
	import '../app.css';
	let { children }: { children: Snippet } = $props();
	const bookingGuest = $derived(
		['/library/', '/media/viewer/', '/book/', '/booking/manage/', '/contract-sign/', '/physio-sign/'].some((prefix) =>
			page.route.id?.startsWith(prefix),
		) || page.route.id === '/sign-complete',
	);
</script>

{#if bookingGuest}{#key page.url.hash}{@render children()}{/key}{:else}<WorkspaceShell>
		{@render children()}
	</WorkspaceShell>{/if}
