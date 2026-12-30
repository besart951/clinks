<script lang="ts">
	import { page } from '$app/state';
	import { insideOverlay } from '#lib/state/page-keys';
	import { onMount, type Snippet } from 'svelte';
	import MobileHeader from '#lib/components/shell/MobileHeader.svelte';
	import { SidebarProvider, SidebarInset } from '@clinks/ui/components/ui/sidebar';
	import { MobileHeading, setMobileHeading } from '#lib/features/shell/mobile-heading.svelte';
	import AppSidebar from '#lib/components/shell/AppSidebar.svelte';
	import Banners from '#lib/components/shell/Banners.svelte';
	import CommandPalette from '#lib/components/shell/CommandPalette.svelte';
	import MobileNav from '#lib/components/shell/MobileNav.svelte';
	import MailAlertsWatcher from '#lib/components/shell/MailAlertsWatcher.svelte';
	import ShortcutsDialog from '#lib/components/shell/ShortcutsDialog.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import { allNavigationItems, canNavigate } from '#lib/features/shell/navigation-items';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import QuickCreateSheets from '#lib/components/shell/QuickCreateSheets.svelte';
	import { QuickCreate, setQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { WriteMail, setWriteMail } from '#lib/features/mail/write-mail.svelte';
	import WriteMailDialog from '#lib/components/mail/WriteMailDialog.svelte';
	import TwoFactorGate from '#lib/components/auth/TwoFactorGate.svelte';

	let { children }: { children: Snippet } = $props();
	const workspace = useWorkspace();
	const session = workspace.session;
	const ready = $derived(session.status === 'authenticated' && session.tenantId !== null);
	/** Holds the two-factor gate open from the start of the setup until the recovery codes were read. */
	let enrolling = $state(false);
	let paletteOpen = $state(false);
	const quick = new QuickCreate();
	setQuickCreate(quick);
	setMobileHeading(new MobileHeading());
	const writeMail = new WriteMail(workspace, quick);
	setWriteMail(writeMail);
	let shortcutsOpen = $state(false);
	let leader = 0;

	onMount(async () => {
		await session.ready;
		if (session.status !== 'authenticated' || !session.tenantId)
			await navigate(landingPath(session), { replace: true });
	});

	function typing(target: EventTarget | null) {
		return (
			target instanceof HTMLElement &&
			(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
		);
	}

	function onKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			paletteOpen = !paletteOpen;
			return;
		}
		if (typing(event.target) || insideOverlay(event.target)) return;
		const leading = Date.now() - leader < 1200;
		if (!leading && workspace.shortcuts.pageKeys?.handle(event)) {
			event.preventDefault();
			return;
		}
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === '?') {
			shortcutsOpen = true;
		} else if (event.key === 'g') {
			leader = Date.now();
		} else if (leading) {
			const item = allNavigationItems.find((candidate) => candidate.shortcut === event.key);
			leader = 0;
			if (item && canNavigate(item, session)) void navigate(item.path);
		} else if (event.key === 'n' && workspace.shortcuts.newAction) {
			event.preventDefault();
			workspace.shortcuts.newAction();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if ready && (session.twoFactorMissing || enrolling)}
	<TwoFactorGate bind:open={enrolling} />
{:else if ready}
	<SidebarProvider>
		{#key session.tenantId}
			{#if session.hasModule('mail') && session.can('mail.read')}<MailAlertsWatcher />{/if}
			<AppSidebar actions={{ search: () => (paletteOpen = true), shortcuts: () => (shortcutsOpen = true) }} />
		{/key}
		<SidebarInset class="workspace-body flex min-h-dvh min-w-0 flex-col">
			<MobileHeader search={() => (paletteOpen = true)} />
			<Banners />
			<main class="w-full min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-5">
				{#key `${session.tenantId}:${JSON.stringify(page.params)}`}
					{@render children()}
				{/key}
			</main>
		</SidebarInset>
		<MobileNav />
		{#key session.tenantId}
			<CommandPalette bind:open={paletteOpen} />
			<QuickCreateSheets {quick} />
			<WriteMailDialog model={writeMail} />
		{/key}
		<ShortcutsDialog bind:open={shortcutsOpen} />
	</SidebarProvider>
{:else}
	<div class="mx-auto max-w-2xl p-10"><SkeletonRows /></div>
{/if}
