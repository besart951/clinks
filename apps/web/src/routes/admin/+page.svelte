<script lang="ts">
	import { onMount } from 'svelte';
	import Link2 from '@lucide/svelte/icons/link-2';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import PlatformErrors from '#lib/components/admin/PlatformErrors.svelte';
	import PlatformTenants from '#lib/components/admin/PlatformTenants.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import LocalePicker from '#lib/components/common/LocalePicker.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import { requestSignOut } from '#lib/features/shell/sign-out';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const platform = workspace.account.platform;
	let ready = $state(false);
	let confirm = $state<ConfirmRequest | null>(null);

	onMount(() => {
		void session.ready.then(async () => {
			if (session.status !== 'authenticated') {
				await navigate(landingPath(session), { replace: true });
				return;
			}
			ready = true;
		});
	});

	async function signOut() {
		confirm = await requestSignOut(workspace, () => navigate('/login'));
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.admin.title')} · CLinks</title></svelte:head>

<header
	class="flex min-h-14 max-md:bg-card max-md:px-(--mobile-gutter) max-md:py-3 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-2"
>
	<div class="flex items-center gap-2 sm:gap-3">
		<span
			class="bg-foreground text-background max-md:bg-primary max-md:text-primary-foreground grid size-8 shrink-0 place-items-center rounded-lg"
		>
			<Link2 class="size-4" />
		</span>
		<h1 class="font-semibold">{workspace.t('ui.ws.admin.title')}</h1>
		<Badge variant="secondary" class="hidden sm:inline-flex">{workspace.t('ui.super_administrator')}</Badge>
	</div>
	<div class="ms-auto flex items-center gap-2">
		<LocalePicker />
		<Button variant="outline" size="sm" onclick={signOut}>{workspace.t('ui.sign_out')}</Button>
	</div>
</header>
<main class="mobile-page mx-auto max-w-6xl max-md:space-y-5 space-y-3 p-3 sm:p-5">
	{#if ready && !session.isSuperAdministrator}
		<Forbidden />
	{:else if ready}
		<!-- Workspaces only where the backend has a backoffice for them; the error log on every backend. -->
		{#if platform}<PlatformTenants {platform} />{/if}
		<PlatformErrors />
	{/if}
</main>
<ConfirmDialog bind:request={confirm} />
