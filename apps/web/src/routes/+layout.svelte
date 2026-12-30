<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import WorkspaceShell from '#lib/components/shell/WorkspaceShell.svelte';
	import { MediaLanguageState } from '#lib/features/media/content-language.svelte';
	import { setMediaLanguage } from '#lib/features/media/public-language';
	import '../app.css';
	import { applyPublicTheme } from '#lib/public-theme';
	let { children }: { children: Snippet } = $props();
	setMediaLanguage(new MediaLanguageState());
	const bookingGuest = $derived(
		['/library/', '/media/viewer/', '/media-account/', '/book/', '/booking/manage/', '/contract-sign/'].some((prefix) =>
			page.route.id?.startsWith(prefix),
		) || page.route.id === '/sign-complete',
	);
	// Public routes do not create a WorkspaceShell, which normally applies the preferred theme.
	$effect(() => {
		if (bookingGuest) return applyPublicTheme('page');
	});
</script>

{#if bookingGuest}{#key page.url.href}{@render children()}{/key}{:else}<WorkspaceShell>
		{@render children()}
	</WorkspaceShell>{/if}
