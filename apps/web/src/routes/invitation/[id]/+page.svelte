<script lang="ts">
	import MailOpen from '@lucide/svelte/icons/mail-open';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import { authMessage } from '#lib/features/auth/submission.svelte';
	import { ApiError } from '#lib/data/api-error';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import type { InvitationDetails } from '@clinks/contracts/account/invitations';
	import { landingPath } from '#lib/features/auth/landing';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	// The demo links by invitation id, the real mail by a one-time token.
	const token = page.params.id ?? '';
	let details = $state<InvitationDetails | null>(null);
	let problem = $state.raw<unknown>(null);
	let error = $derived(problem ? authMessage(workspace, problem) : '');
	let unavailable = $state(false);
	let firstName = $state('');
	let lastName = $state('');
	let password = $state('');
	let busy = $state(false);

	onMount(async () => {
		try {
			details = await workspace.auth.invitationDetails(token);
		} catch (failure) {
			problem = failure;
			unavailable =
				failure instanceof ApiError &&
				(failure.code === 'not_found' ||
					failure.serverCode === 'error.invitation_expired' ||
					(!workspace.auth.remote && failure.code === 'validation'));
		}
	});

	async function accept(event: SubmitEvent) {
		event.preventDefault();
		if (!details || busy) return;
		problem = null;
		busy = true;
		try {
			const accepted = await workspace.auth.acceptInvitation(token, {
				firstName,
				lastName,
				password: details.hasAccount ? undefined : password,
			});
			const session = workspace.session;
			if (accepted.signedInAs) {
				await session.adopt(accepted.signedInAs, accepted.tenantId);
				await navigate(landingPath(session));
				return;
			}
			if (session.status === 'authenticated' && session.user?.email === details.email) {
				await session.refresh();
				await session.switchTenant(accepted.tenantId);
				await navigate(landingPath(session));
				return;
			}
			toast.success(workspace.t('ui.ws.invitation.accepted_login'));
			await navigate('/login');
		} catch (failure) {
			problem = failure;
			if (
				failure instanceof ApiError &&
				(failure.code === 'not_found' ||
					failure.serverCode === 'error.invitation_expired' ||
					failure.serverCode === 'error.invitation_invalid')
			) {
				details = null;
				password = '';
				unavailable = true;
			}
		} finally {
			busy = false;
		}
	}
</script>

<AuthShell
	title={workspace.t('ui.accept_invitation')}
	description={details
		? workspace.t('ui.ws.invitation.text', { tenant: details.tenantName, role: details.roleName })
		: undefined}
>
	{#if error && !details}
		<div role="alert" class="flex items-start gap-3 rounded-lg border p-3 text-sm wrap-anywhere">
			<Link2Off class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
			<div class="space-y-1">
				<p class="font-medium">{error}</p>
				{#if unavailable}<p class="text-muted-foreground">{workspace.t('ui.ws.invitation.new_link')}</p>{/if}
			</div>
		</div>
		<Button href={href('/login')} variant="outline">{workspace.t('ui.ws.auth.back_to_login')}</Button>
	{:else if !details}
		<SkeletonRows rows={2} />
	{:else}
		<form class="space-y-4" onsubmit={accept}>
			{#if error}<Alert.Root variant="destructive"><Alert.Description>{error}</Alert.Description></Alert.Root>{/if}
			<div class="bg-muted/50 flex items-start gap-2 rounded-lg border p-3 text-sm">
				<MailOpen class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
				<dl class="min-w-0">
					<dt class="text-muted-foreground text-xs">{workspace.t('ui.email')}</dt>
					<dd class="font-medium wrap-anywhere">{details.email}</dd>
				</dl>
			</div>
			{#if !details.hasAccount}
				<div class="grid grid-cols-2 gap-3">
					<FormField id="iv-first" label={workspace.t('ui.ws.field.first_name')}>
						<Input id="iv-first" name="firstName" autocomplete="given-name" bind:value={firstName} />
					</FormField>
					<FormField id="iv-last" label={workspace.t('ui.ws.field.last_name')}>
						<Input id="iv-last" name="lastName" autocomplete="family-name" bind:value={lastName} />
					</FormField>
				</div>
				<FormField id="iv-password" label={workspace.t('ui.password')}>
					<PasswordInput
						id="iv-password"
						name="password"
						autocomplete="new-password"
						minlength={10}
						required
						bind:value={password}
					/>
				</FormField>
			{/if}
			{#if workspace.session.status === 'authenticated' && workspace.session.user?.email !== details.email}<p
					class="text-muted-foreground text-xs"
				>
					{workspace.t('ui.invitation_replaces_session')}
				</p>{/if}
			<Button type="submit" class="w-full" disabled={busy}>{workspace.t('ui.accept_invitation')}</Button>
		</form>
	{/if}
</AuthShell>
