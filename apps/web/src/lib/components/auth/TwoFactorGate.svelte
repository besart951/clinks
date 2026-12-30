<!--
	Shown instead of the workspace while its tenant requires two-factor sign-in and this person has none: until it is
	set up the API hands out none of the tenant's data. `open` holds the gate until the recovery codes were read.
-->
<script lang="ts">
	import PhoneLink from '#lib/components/auth/PhoneLink.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { ProfileModel } from '#lib/features/settings/profile.svelte';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();
	const workspace = useWorkspace();
	const session = workspace.session;
	const model = new ProfileModel(workspace);
	const enabled = $derived(session.user?.twoFactorEnabled ?? false);

	async function start() {
		open = await model.startTwoFactor();
	}

	async function confirm(event: SubmitEvent) {
		event.preventDefault();
		await model.setTwoFactor(true);
	}

	async function leave() {
		await session.signOut();
		await navigate('/login');
	}
</script>

<AuthShell
	title={workspace.t('ui.ws.auth.two_factor_gate_title')}
	description={workspace.t('ui.ws.auth.two_factor_gate_text', { tenant: session.tenant?.name ?? '' })}
>
	{#if enabled}
		<div class="space-y-4">
			<p role="status">{workspace.t('ui.ws.auth.two_factor_gate_done')}</p>
			{#if model.recoveryCodes.length}
				<p class="text-sm">{workspace.t('ui.ws.settings.recovery_codes')}</p>
				<pre class="bg-muted max-w-full overflow-x-auto rounded-lg p-3 text-sm">{model.recoveryCodes.join('\n')}</pre>
			{/if}
			<Button class="w-full" onclick={() => (open = false)}>
				{workspace.t('ui.ws.auth.two_factor_gate_continue')}
			</Button>
		</div>
	{:else if open}
		<form class="space-y-4" onsubmit={confirm} novalidate>
			{#if workspace.auth.remote}
				<div class="space-y-1 text-sm">
					<p>{workspace.t('ui.ws.auth.two_factor_gate_secret')}</p>
					<p class="bg-muted rounded-lg p-3 font-mono break-all select-all">{model.twoFactorSecret}</p>
				</div>
			{:else}
				<p class="text-sm">{workspace.t('ui.ws.settings.two_factor_setup')}</p>
			{/if}
			<FormField
				id="gate-code"
				label={workspace.t('ui.ws.auth.code')}
				feedback={{
					error: model.fields.code,
					hint: workspace.auth.remote ? undefined : workspace.t('ui.ws.auth.two_factor_demo_hint'),
				}}
			>
				<Input
					id="gate-code"
					class="h-10 font-mono text-base tracking-widest tabular-nums"
					name="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					maxlength={6}
					required
					bind:value={model.twoFactorCode}
				/>
			</FormField>
			<Button type="submit" class="w-full" disabled={model.busy}>{workspace.t('ui.ws.auth.verify_submit')}</Button>
		</form>
	{:else}
		<Button class="w-full" disabled={model.busy} onclick={start}>
			{workspace.t('ui.ws.auth.two_factor_gate_start')}
		</Button>
	{/if}
	{#if workspace.phones}{#key workspace.session.user?.id + '/' + workspace.session.tenantId}<PhoneLink />{/key}{/if}
	{#if !enabled}
		<Button variant="ghost" class="mt-2 w-full" onclick={leave}>{workspace.t('ui.sign_out')}</Button>
	{/if}
</AuthShell>
