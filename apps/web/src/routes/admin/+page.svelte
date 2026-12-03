<script lang="ts">
	import { onMount } from 'svelte';
	import Link2 from '@lucide/svelte/icons/link-2';
	import ServerOff from '@lucide/svelte/icons/server-off';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import PlatformTenants from '#lib/components/admin/PlatformTenants.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import LocalePicker from '#lib/components/shell/LocalePicker.svelte';
	import { landingPath } from '#lib/features/auth/auth-forms.svelte';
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

<header class="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-2">
	<div class="flex items-center gap-2 sm:gap-3">
		<span class="bg-foreground text-background grid size-8 shrink-0 place-items-center rounded-lg">
			<Link2 class="size-4" />
		</span>
		<span class="font-semibold">{workspace.t('ui.ws.admin.title')}</span>
		<Badge variant="secondary" class="hidden sm:inline-flex">{workspace.t('ui.super_administrator')}</Badge>
	</div>
	<div class="ms-auto flex items-center gap-2">
		<LocalePicker />
		<Button variant="outline" size="sm" onclick={signOut}>{workspace.t('ui.sign_out')}</Button>
	</div>
</header>
<main class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
	{#if ready && !session.isSuperAdministrator}
		<Forbidden />
	{:else if ready && platform}
		<PlatformTenants {platform} />
	{:else if ready}
		<EmptyState
			icon={ServerOff}
			title={workspace.t('ui.ws.admin.unavailable')}
			description={workspace.t('ui.ws.admin.unavailable_text')}
		/>
	{/if}
</main>
<ConfirmDialog bind:request={confirm} />
