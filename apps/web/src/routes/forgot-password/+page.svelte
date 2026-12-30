<script lang="ts">
	import { tick } from 'svelte';
	import Link2Off from '@lucide/svelte/icons/link-2-off';

	import PasswordInput from '#lib/components/auth/PasswordInput.svelte';
	import MailCheck from '@lucide/svelte/icons/mail-check';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { PasswordResetForm } from '#lib/features/auth/codes.svelte';
	import { passAuthEmail } from '#lib/features/auth/email';
	import { href, navigate, routeQuery } from '#lib/navigation';
	import { page } from '$app/state';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	// The reset mail links here with ?token=…
	let form = $state.raw(new PasswordResetForm(workspace, routeQuery(page.url).get('token')));
	async function requestNewLink() {
		form = new PasswordResetForm(workspace);
		await navigate('/forgot-password', { replace: true });
		await tick();
		document.getElementById('email')?.focus();
	}

	function request(event: SubmitEvent) {
		event.preventDefault();
		if (!form.busy) void form.request();
	}

	async function reset(event: SubmitEvent) {
		event.preventDefault();
		if (form.busy) return;
		if (!(await form.reset())) {
			await tick();
			if (form.invalidLink) {
				form.password = '';
				form.code = '';
				document.getElementById('new-link')?.focus();
			} else document.getElementById(form.fields.code ? 'code' : 'password')?.focus();
		}
	}
</script>

<AuthShell
	title={workspace.t('ui.ws.auth.forgot_title')}
	description={form.step === 'request'
		? workspace.t(workspace.auth.remote ? 'ui.ws.auth.forgot_link_text' : 'ui.ws.auth.forgot_text')
		: undefined}
>
	{#if form.step === 'request'}
		<form class="space-y-4" onsubmit={request}>
			{#if form.error}<p class="text-destructive text-sm" role="alert">{form.error}</p>{/if}
			<FormField id="email" label={workspace.t('ui.email')}>
				<Input id="email" type="email" name="email" required autocomplete="email" bind:value={form.email} />
			</FormField>
			<Button type="submit" class="w-full" disabled={form.busy}>
				{workspace.t(workspace.auth.remote ? 'ui.ws.auth.send_reset_link' : 'ui.ws.auth.send_reset')}
			</Button>
		</form>
	{:else if form.step === 'sent' || form.step === 'reset'}
		{#if !form.fromLink}
			<div class="bg-muted/50 flex gap-3 rounded-xl border p-3 text-sm wrap-anywhere" role="status">
				<MailCheck class="mt-0.5 size-4 shrink-0" />
				<p>
					{workspace.t(workspace.auth.remote ? 'ui.ws.auth.reset_link_sent' : 'ui.ws.auth.reset_sent', {
						email: form.email,
					})}
				</p>
			</div>
		{/if}
		<!-- With the real API the mail holds a link instead of a code, so the form appears once it is opened. -->
		{#if form.invalidLink}
			<div class="flex gap-2 rounded-lg border p-3 text-sm wrap-anywhere" role="alert">
				<Link2Off class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />{form.error}
			</div>
			<Button id="new-link" class="w-full" onclick={requestNewLink}>{workspace.t('ui.ws.auth.another_link')}</Button>
		{:else if form.fromLink || !workspace.auth.remote}
			<form class="space-y-4" onsubmit={reset}>
				{#if form.error && !form.fields.password && !form.fields.code}<p class="text-destructive text-sm" role="alert">
						{form.error}
					</p>{/if}
				{#if !form.fromLink}
					<FormField
						id="code"
						label={workspace.t('ui.ws.auth.code')}
						feedback={{ error: form.fields.code, hint: workspace.t('ui.ws.auth.verify_demo_hint') }}
					>
						<Input
							id="code"
							aria-invalid={!!form.fields.code}
							aria-describedby={form.fields.code ? 'code-error' : 'code-hint'}
							name="code"
							class="font-mono text-base tracking-widest tabular-nums"
							required
							inputmode="numeric"
							autocomplete="one-time-code"
							maxlength={6}
							bind:value={form.code}
						/>
					</FormField>
				{/if}
				<FormField
					id="password"
					label={workspace.t('ui.ws.auth.new_password')}
					feedback={{ error: form.fields.password }}
				>
					<PasswordInput
						id="password"
						name="password"
						autocomplete="new-password"
						minlength={workspace.auth.remote ? 10 : 8}
						maxlength={200}
						required
						bind:value={form.password}
					/>
				</FormField>
				<Button type="submit" class="w-full" disabled={form.busy}>{workspace.t('ui.ws.auth.set_password')}</Button>
			</form>
		{/if}
	{:else}
		<p class="text-sm" role="status">{workspace.t('ui.ws.auth.password_changed')}</p>
		<Button onclick={() => passAuthEmail(workspace, form.email)} href={href('/login')} class="w-full">
			{workspace.t('ui.sign_in')}
		</Button>
	{/if}
	{#snippet footer()}
		{#if form.step !== 'done'}
			<a
				class="text-foreground font-medium underline underline-offset-4"
				href={href('/login')}
				onclick={() => passAuthEmail(workspace, form.email)}
			>
				{workspace.t('ui.ws.auth.back_to_login')}
			</a>{/if}
	{/snippet}
</AuthShell>
