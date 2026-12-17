<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	let password = $state(''),
		code = $state(''),
		qr = $state(''),
		busy = $state(false),
		error = $state('');
	let devices = $state<{ id: string; label: string }[]>([]);
	let confirm = $state('');
	let waiting = $state(false);
	let alive = true;
	let expires = 0;
	async function refresh() {
		try {
			const status = await workspace.auth.phones?.();
			if (!alive || !status) return;
			const rows = status.devices;
			const linked = (qr || waiting || expires > 0) && rows.some((r) => !devices.some((d) => d.id === r.id));
			waiting = status.awaitingConfirmation && !linked;
			if (waiting || linked) qr = '';
			if (linked) {
				expires = 0;
				await workspace.session.refreshPhone();
			}
			devices = rows;
		} catch {
			if (alive) error = workspace.t('error.ws.offline');
		}
	}
	onMount(() => {
		void refresh();
		const timer = setInterval(() => {
			if (busy || !(waiting || qr || expires > 0)) return;
			if (Date.now() >= expires) qr = '';
			// A scan just before expiry still has five minutes to confirm on the phone.
			if (!waiting && Date.now() >= expires + 300000) expires = 0;
			void refresh();
		}, 3000);
		return () => {
			alive = false;
			clearInterval(timer);
		};
	});
	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!workspace.auth.linkPhone || busy) return;
		busy = true;
		error = '';
		qr = '';
		try {
			const token = await workspace.auth.linkPhone(password, code);
			const { toDataURL } = await import('qrcode');
			waiting = false;
			expires = Date.now() + 120000;
			qr = await toDataURL('clinks:pair:' + token, { width: 224, margin: 4 });
		} catch (e) {
			error = e instanceof Error ? e.message : workspace.t('error.internal');
		} finally {
			password = code = '';
			busy = false;
		}
	}
	async function revoke(id: string) {
		if (confirm !== id) {
			confirm = id;
			return;
		}
		busy = true;
		try {
			await workspace.auth.revokePhone?.(id);
			await refresh();
			await workspace.session.refreshPhone();
		} catch (e) {
			error = e instanceof Error ? e.message : workspace.t('error.internal');
		} finally {
			busy = false;
			confirm = '';
		}
	}
</script>

<details class="my-3 min-w-0 rounded-xl border p-3">
	<summary class="cursor-pointer font-medium">{workspace.t('ui.mobile.security')}</summary>
	{#each devices as device (device.id)}
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
			<span class="break-all">{device.label}</span>
			<Button type="button" variant="outline" disabled={busy} onclick={() => revoke(device.id)}>
				{workspace.t(confirm === device.id ? 'ui.mobile.confirm' : 'ui.mobile.block')}
			</Button>
			{#if confirm === device.id}<Button type="button" variant="ghost" onclick={() => (confirm = '')}>
					{workspace.t('ui.ws.cancel')}
				</Button>{/if}
		</div>
	{/each}
	{#if waiting}<p role="status" class="mt-3 text-sm">{workspace.t('ui.mobile.pair_pending')}</p>{/if}
	{#if qr}
		<p role="status" class="mt-3 text-sm">{workspace.t('ui.mobile.pair_help')}</p>
		<img class="mx-auto max-w-full" src={qr} alt={workspace.t('ui.mobile.pair')} width="224" height="224" />
		<Button
			type="button"
			variant="ghost"
			onclick={() => {
				qr = '';
				expires = 0;
			}}
		>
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
						bind:value={code}
					/>
				</label>
			{/if}
			<Button type="submit" disabled={busy}>{workspace.t('ui.mobile.pair')}</Button>
		</form>
	{/if}
	{#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
</details>
