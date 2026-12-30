<script lang="ts">
	import { page } from '$app/state';
	import { watchInactivity } from '#lib/session/idle';
	import { navigate } from '#lib/navigation';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { Toaster } from '@clinks/ui/toaster';
	import { TooltipProvider } from '@clinks/ui/components/ui/tooltip';
	import { setWorkspace, type Workspace } from '#lib/workspace.svelte';

	/** The app around a started workspace: its context, theme, network, idle sign-out and toasts. */
	let { workspace, children }: { workspace: Workspace; children: Snippet } = $props();
	// The workspace is created once, before this mounts; the shell never hands over another.
	const started = untrack(() => workspace);
	setWorkspace(started);
	void started.session.restore();
	const publicParamKey = $derived(page.route.id?.startsWith('/(app)') ? '' : JSON.stringify(page.params));

	onMount(() => {
		document.documentElement.lang = workspace.i18n.locale;
		const stopTheme = workspace.theme.initialize();
		const stopNetwork = workspace.network.watchBrowser();
		const minutes = Number(import.meta.env.VITE_IDLE_MINUTES ?? 30);
		const stopIdle = workspace.serverSession
			? watchInactivity(
					async () => {
						await workspace.session.signOut();
						await navigate('/login');
					},
					() => workspace.session.status === 'authenticated' && workspace.sync?.pendingWrites === 0,
					Number.isFinite(minutes) && minutes > 0 ? minutes : 30,
				)
			: () => {};
		const resume = () => {
			if (workspace.serverSession && workspace.session.status === 'authenticated' && !workspace.serverSession.signedIn)
				void workspace.run(() => workspace.session.restore());
		};
		window.addEventListener('online', resume);
		return () => {
			window.removeEventListener('online', resume);
			stopIdle();
			stopTheme();
			stopNetwork();
		};
	});
</script>

<!-- Faults nothing caught go to the error log, so the operator learns of them before a customer calls. -->
<svelte:window
	onerror={(event: Event) =>
		started.errorLog.report(event instanceof ErrorEvent ? (event.error ?? event.message) : null)}
	onunhandledrejection={(event) => started.errorLog.report(event.reason)}
/>

<TooltipProvider delayDuration={300}>
	{#key publicParamKey}
		{@render children()}
	{/key}
</TooltipProvider>
<!-- Above a fixed action bar while one sits at the bottom (`actionBar` sets --action-bar), so no toast covers its buttons. -->
<Toaster
	theme={workspace.theme.mode}
	position="bottom-right"
	closeButton
	closeButtonAriaLabel={workspace.t('ui.ws.close')}
	containerAriaLabel={workspace.t('ui.ws.notifications.title')}
	offset={{ bottom: 'calc(24px + var(--action-bar, 0px))' }}
	mobileOffset={{ bottom: 'calc(16px + var(--action-bar, 0px))' }}
/>
