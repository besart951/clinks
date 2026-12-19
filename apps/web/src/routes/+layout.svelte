<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import WorkspaceShell from '#lib/components/shell/WorkspaceShell.svelte';
	import { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { setMediaLanguage } from '#lib/features/media/public-language';
	import '../app.css';
	import { ThemeController } from '#lib/state/theme.svelte';
	import { StoragePreferences, browserStorage } from '#lib/platform/web-storage';
	let { children }: { children: Snippet } = $props();
	setMediaLanguage(new PublicBookingLocale());
	const bookingGuest = $derived(
		['/library/', '/media/viewer/', '/media-account/', '/book/', '/booking/manage/', '/contract-sign/'].some((prefix) =>
			page.route.id?.startsWith(prefix),
		) || page.route.id === '/sign-complete',
	);
	// Public routes do not create a WorkspaceShell, which normally applies the preferred theme.
	$effect(() => {
		if (bookingGuest) return new ThemeController(new StoragePreferences(browserStorage())).initialize();
	});
</script>

{#if bookingGuest}{#key page.url.href}{@render children()}{/key}{:else}<WorkspaceShell>
		{@render children()}
	</WorkspaceShell>{/if}
