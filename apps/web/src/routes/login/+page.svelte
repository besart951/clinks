<script lang="ts">
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import DemoAccounts from '#lib/components/auth/DemoAccounts.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { LoginForm, landingPath, passAuthEmail } from '#lib/features/auth/auth-forms.svelte';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const form = new LoginForm(workspace);
	let waiting = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (form.busy) return;
		const timer = setTimeout(() => (waiting = true), 2000);
		try {
			if (await form.submit()) await navigate(landingPath(workspace.session));
		} finally {
			clearTimeout(timer);
			waiting = false;
		}
	}

	function pick(email: string, password: string) {
		form.email = email;
		form.password = password;
	}
</script>

<AuthShell title={workspace.t('ui.welcome_back')} description={workspace.t('ui.ws.auth.login_text')}>
	<form class="space-y-4" onsubmit={submit} novalidate>
		{#if form.error}
			<Alert.Root variant="destructive" aria-live="polite">
				<Alert.Description>{form.error}</Alert.Description>
			</Alert.Root>
		{/if}
		<FormField id="email" label={workspace.t('ui.email')}>
			<Input id="email" type="email" autocomplete="email" bind:value={form.email} required />
		</FormField>
		<FormField id="password" label={workspace.t('ui.password')}>
			<PasswordInput id="password" autocomplete="current-password" bind:value={form.password} required />
		</FormField>
		<div class="flex justify-end text-sm">
			<a
				class="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
				href={href('/forgot-password')}
				onclick={() => passAuthEmail(workspace, form.email)}
			>
				{workspace.t('ui.ws.auth.forgot_link')}
			</a>
		</div>
		<Button type="submit" class="w-full" disabled={form.busy}>
			{form.busy ? workspace.t('ui.loading') : workspace.t('ui.sign_in')}
		</Button>
		<div role="status" class="text-muted-foreground text-sm">
			{#if waiting}{workspace.t('ui.ws.auth.login_wait')}{/if}
		</div>
	</form>
	{#if workspace.demo}
		<DemoAccounts onPick={pick} />
	{/if}
	{#snippet footer()}
		{workspace.t('ui.no_account')}
		<a class="text-foreground font-medium underline-offset-4 hover:underline" href={href('/signup')}>
			{workspace.t('ui.create_account')}
		</a>
	{/snippet}
</AuthShell>
