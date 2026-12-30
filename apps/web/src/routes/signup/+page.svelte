<script lang="ts">
	import { focusAuthError } from '#lib/components/auth/submit-focus';
	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { SignupForm } from '#lib/features/auth/signup.svelte';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const form = new SignupForm(workspace);
	const minimum = workspace.auth.remote ? 10 : 8;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const element = event.currentTarget;
		if (!(element instanceof HTMLFormElement) || form.busy) return;
		if (!element.checkValidity()) return focusAuthError(element);
		if (await form.submit()) await navigate('/verify-email');
		else await focusAuthError(element);
	}
</script>

<AuthShell title={workspace.t('ui.create_account')} description={workspace.t('ui.ws.auth.signup_text')}>
	<form class="space-y-4" onsubmit={submit} novalidate>
		<!-- Errors without a field (too many attempts, offline) would otherwise go unseen. -->
		{#if form.error && Object.keys(form.fields).length === 0}
			<Alert.Root variant="destructive" aria-live="polite" tabindex={-1}>
				<Alert.Description>{form.error}</Alert.Description>
			</Alert.Root>
		{/if}
		<div class="grid grid-cols-2 gap-3">
			<FormField
				id="first-name"
				label={workspace.t('ui.ws.field.first_name')}
				feedback={{ error: form.fields.firstName }}
			>
				<Input
					id="first-name"
					name="given-name"
					required
					autocomplete="given-name"
					bind:value={form.firstName}
					aria-invalid={!!form.fields.firstName}
				/>
			</FormField>
			<FormField id="last-name" label={workspace.t('ui.ws.field.last_name')} feedback={{ error: form.fields.lastName }}>
				<Input
					id="last-name"
					name="family-name"
					required
					autocomplete="family-name"
					bind:value={form.lastName}
					aria-invalid={!!form.fields.lastName}
				/>
			</FormField>
		</div>
		<FormField id="email" label={workspace.t('ui.email')} feedback={{ error: form.fields.email }}>
			<Input
				id="email"
				type="email"
				required
				name="email"
				inputmode="email"
				autocapitalize="none"
				spellcheck="false"
				autocomplete="username"
				bind:value={form.email}
				aria-invalid={!!form.fields.email}
			/>
		</FormField>
		<FormField
			id="password"
			label={workspace.t('ui.password')}
			feedback={{ error: form.fields.password, hint: workspace.t('ui.ws.auth.password_hint', { min: minimum }) }}
		>
			<PasswordInput
				id="password"
				name="password"
				required
				minlength={minimum}
				maxlength={200}
				autocomplete="new-password"
				bind:value={form.password}
				aria-invalid={!!form.fields.password}
			/>
		</FormField>
		<div class="space-y-1">
			<label class="flex items-start gap-2 text-sm">
				<Checkbox
					bind:checked={form.acceptedTerms}
					aria-invalid={!!form.fields.terms}
					aria-describedby={form.fields.terms ? 'terms-error' : undefined}
				/>
				<span>{workspace.t('ui.ws.auth.accept_terms')}</span>
			</label>
			{#if form.fields.terms}<p id="terms-error" class="text-destructive text-xs" aria-live="polite">
					{form.fields.terms}
				</p>{/if}
		</div>
		<Button type="submit" class="h-10 w-full" disabled={form.busy}>{workspace.t('ui.create_account')}</Button>
	</form>
	{#snippet footer()}
		{workspace.t('ui.already_have_account')}
		<a
			class="text-foreground inline-block font-medium underline underline-offset-4 max-md:-my-3 max-md:py-3"
			href={href('/login')}
		>
			{workspace.t('ui.sign_in')}
		</a>
	{/snippet}
</AuthShell>
