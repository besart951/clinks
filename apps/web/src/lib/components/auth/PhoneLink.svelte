<script lang="ts">
	import { PhoneLinkModel } from '#lib/features/auth/phone-link.svelte';
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new PhoneLinkModel(workspace);
	let password = $state(''),
		code = $state('');
	onMount(() => {
		void model.refresh();
		const timer = setInterval(() => void model.tick(), 3000);
		return () => {
			clearInterval(timer);
			model.dispose();
		};
	});
	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (model.busy) return;
		void model.start(password, code);
		password = code = '';
	}
</script>

<details class="my-3 min-w-0 rounded-xl border p-3">
	<summary class="cursor-pointer font-medium">{workspace.t('ui.mobile.security')}</summary>
	{#each model.devices as device (device.id)}
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
			<span class="break-all">{device.label}</span>
			<Button type="button" variant="outline" disabled={model.busy} onclick={() => model.revoke(device.id)}>
				{workspace.t(model.confirm === device.id ? 'ui.mobile.confirm' : 'ui.mobile.block')}
			</Button>
			{#if model.confirm === device.id}<Button type="button" variant="ghost" onclick={() => (model.confirm = '')}>
					{workspace.t('ui.ws.cancel')}
				</Button>{/if}
		</div>
	{/each}
	{#if model.waiting}<p role="status" class="mt-3 text-sm">{workspace.t('ui.mobile.pair_pending')}</p>{/if}
	{#if model.qr}
		<p role="status" class="mt-3 text-sm">{workspace.t('ui.mobile.pair_help')}</p>
		<img class="mx-auto max-w-full" src={model.qr} alt={workspace.t('ui.mobile.pair')} width="224" height="224" />
		<Button type="button" variant="ghost" onclick={() => model.closeCode()}>
			{workspace.t('ui.mobile.close')}
		</Button>
	{:else}
		<form method="post" aria-label={workspace.t('ui.mobile.pair')} onsubmit={submit} class="mt-3 space-y-3">
			<label class="block">
				{workspace.t('ui.password')}<Input
					name="password"
					type="password"
					autocomplete="current-password"
					required
					disabled={model.busy}
					bind:value={password}
				/>
			</label>
			{#if workspace.session.user?.twoFactorEnabled}
				<label class="block">
					{workspace.t('ui.mobile.backup')}<Input
						name="code"
						autocapitalize="none"
						spellcheck={false}
						autocomplete="one-time-code"
						required
						maxlength={20}
						disabled={model.busy}
						bind:value={code}
					/>
				</label>
			{/if}
			<Button type="submit" disabled={model.busy}>{workspace.t('ui.mobile.pair')}</Button>
		</form>
	{/if}
	{#if model.error}<p role="alert" class="text-destructive text-sm">{model.error}</p>{/if}
</details>
