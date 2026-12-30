<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { CodeForm } from '#lib/features/auth/codes.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	let needsSignIn = $state(false);
	const form = new CodeForm(workspace, (code) => workspace.session.verifyEmail(code));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (form.busy) return;
		if (!(await form.submit())) {
			document.getElementById('code')?.focus();
			return;
		}
		needsSignIn = workspace.session.status === 'anonymous';
		if (!needsSignIn) await navigate(landingPath(workspace.session));
	}
</script>

<AuthShell
	title={workspace.t('ui.ws.auth.verify_title')}
	description={needsSignIn
		? workspace.t('error.verified_sign_in_required')
		: workspace.t('ui.ws.auth.verify_text', {
				email: workspace.session.user?.email ?? workspace.session.pendingEmail,
			})}
>
	{#if needsSignIn}
		<Button href={href('/login')} class="w-full">{workspace.t('ui.sign_in')}</Button>
	{:else}
		<form class="space-y-4" onsubmit={submit} novalidate>
			<FormField
				id="code"
				label={workspace.t('ui.ws.auth.code')}
				feedback={{
					error: form.error,
					hint: workspace.auth.remote ? undefined : workspace.t('ui.ws.auth.verify_demo_hint'),
				}}
			>
				<Input
					id="code"
					name="code"
					class="h-10 font-mono text-base tracking-widest tabular-nums"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength={6}
					bind:value={form.code}
					aria-invalid={!!form.error}
					aria-describedby={form.error ? 'code-error' : workspace.auth.remote ? undefined : 'code-hint'}
				/>
			</FormField>
			<Button type="submit" class="w-full" disabled={form.busy}>{workspace.t('ui.ws.auth.verify_submit')}</Button>
			<Button
				type="button"
				variant="ghost"
				class="w-full"
				onclick={() =>
					workspace.run(() => workspace.session.resendVerification(), { success: 'ui.ws.auth.code_resent' })}
			>
				{workspace.t('ui.ws.auth.resend_code')}
			</Button>
		</form>
	{/if}
	{#snippet footer()}
		{#if !needsSignIn}
			<a class="text-foreground font-medium underline-offset-4 hover:underline" href={href('/login')}>
				{workspace.t('ui.ws.auth.back_to_login')}
			</a>
		{/if}
	{/snippet}
</AuthShell>
