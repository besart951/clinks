<script lang="ts">
	import { focusAuthError } from '#lib/components/auth/submit-focus';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import DemoAccounts from '#lib/components/auth/DemoAccounts.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { LoginForm } from '#lib/features/auth/login.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import { passAuthEmail } from '#lib/features/auth/email';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const form = new LoginForm(workspace);
	let waiting = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const element = event.currentTarget;
		if (!(element instanceof HTMLFormElement) || form.busy) return;
		if (!element.checkValidity()) return focusAuthError(element);

		const timer = setTimeout(() => (waiting = true), 2000);
		try {
			if (await form.submit()) await navigate(landingPath(workspace.session));
			else await focusAuthError(element);
		} finally {
			clearTimeout(timer);
			waiting = false;
		}
	}

	function pick(email: string, password: string) {
		form.email = email;
		form.password = password;
		document.getElementById('email')?.focus();
	}
</script>

<AuthShell title={workspace.t('ui.welcome_back')} description={workspace.t('ui.ws.auth.login_text')}>
	<form class="space-y-4" onsubmit={submit} novalidate>
		{#if form.error}
			<Alert.Root variant="destructive" aria-live="polite" tabindex={-1}>
				<Alert.Description>{form.error}</Alert.Description>
			</Alert.Root>
		{/if}
		<FormField id="email" label={workspace.t('ui.email')}>
			<Input
				id="email"
				type="email"
				name="email"
				inputmode="email"
				autocapitalize="none"
				spellcheck="false"
				autocomplete="username"
				bind:value={form.email}
				required
			/>
		</FormField>
		<FormField id="password" label={workspace.t('ui.password')}>
			<PasswordInput
				id="password"
				name="password"
				autocomplete="current-password"
				bind:value={form.password}
				required
			/>
		</FormField>
		<div class="flex justify-end text-sm">
			<a
				class="text-foreground inline-flex min-h-8 items-center underline underline-offset-4 max-md:min-h-11 max-md:-my-1.5"
				href={href('/forgot-password')}
				onclick={() => passAuthEmail(workspace, form.email)}
			>
				{workspace.t('ui.ws.auth.forgot_link')}
			</a>
		</div>
		<Button type="submit" class="h-10 w-full" disabled={form.busy}>
			{form.busy ? workspace.t('ui.loading') : workspace.t('ui.sign_in')}
		</Button>
		<div role="status" class="text-muted-foreground text-sm empty:hidden">
			{#if waiting}{workspace.t('ui.ws.auth.login_wait')}{/if}
		</div>
	</form>
	{#if workspace.demo}
		<DemoAccounts onPick={pick} />
	{/if}
	{#snippet footer()}
		{workspace.t('ui.no_account')}
		<a
			class="text-foreground inline-block font-medium underline underline-offset-4 max-md:-my-3 max-md:py-3"
			href={href('/signup')}
		>
			{workspace.t('ui.create_account')}
		</a>
	{/snippet}
</AuthShell>
