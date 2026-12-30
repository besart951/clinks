<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { CodeForm } from '#lib/features/auth/codes.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const form = new CodeForm(workspace, (code) => workspace.session.confirmTwoFactor(code));

	const number = workspace.auth.matchNumber;
	let denied = $state(false);
	onMount(() => {
		if (!number) return;
		let active = true;
		let timer: ReturnType<typeof setTimeout>;
		async function check() {
			try {
				const state = await workspace.session.pollPhone();
				if (!active) return;
				if (state === 'authenticated') {
					await navigate(landingPath(workspace.session));
					return;
				}
				if (state === 'denied') {
					denied = true;
					return;
				}
			} catch {
				/* Retry transient network errors until the server expires this request. */
			}
			if (active) timer = setTimeout(check, 2200);
		}
		timer = setTimeout(check, 1500);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	});
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (form.busy) return;
		if (await form.submit()) await navigate(landingPath(workspace.session));
		else document.getElementById('code')?.focus();
	}

	function cancel() {
		workspace.session.cancelTwoFactor();
		void navigate('/login');
	}
</script>

<AuthShell title={workspace.t('ui.ws.auth.two_factor_title')} description={workspace.t('ui.ws.auth.two_factor_text')}>
	{#if number}
		<div role="status" class="mb-5 text-center">
			{#if denied}{workspace.t('ui.mobile.denied')}{:else}
				<p>{workspace.t('ui.mobile.wait')}</p>
				<strong class="mt-3 block text-5xl tracking-widest tabular-nums">{number}</strong>
			{/if}
		</div>
	{/if}
	<form class="space-y-4" onsubmit={submit} novalidate>
		<FormField
			id="code"
			label={workspace.t(number ? 'ui.mobile.backup' : 'ui.ws.auth.code')}
			feedback={{
				error: form.error,
				hint: workspace.auth.remote ? undefined : workspace.t('ui.ws.auth.two_factor_demo_hint'),
			}}
		>
			<Input
				id="code"
				name="code"
				class="h-10 font-mono text-base tracking-widest tabular-nums"
				inputmode="text"
				autocomplete="one-time-code"
				maxlength={20}
				bind:value={form.code}
				aria-invalid={!!form.error}
				aria-describedby={form.error ? 'code-error' : workspace.auth.remote ? undefined : 'code-hint'}
			/>
		</FormField>
		<Button type="submit" class="w-full" disabled={form.busy}>{workspace.t('ui.ws.auth.verify_submit')}</Button>
		<Button type="button" variant="ghost" class="w-full" onclick={cancel}>{workspace.t('ui.ws.cancel')}</Button>
	</form>
</AuthShell>
