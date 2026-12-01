<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import type { ContractDetail } from '#lib/data/contracts/repositories';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { canAccessContracts, statusLabel } from '#lib/features/contracts/access';
	import type { ContractFieldValues } from '@clinks/domain/contracts';
	import FieldInput from './FieldInput.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';
	let { record, reload }: { record: ContractDetail; reload: () => void } = $props();
	const ws = useWorkspace();
	let confirm = $state<ConfirmRequest | null>(null),
		counter = $state(''),
		place = $state(''),
		saved = $state(false),
		hasSaved = $state(false),
		values = $state<ContractFieldValues>({}),
		error = $state(''),
		busy = $state(false);
	const canWrite = $derived(canAccessContracts(ws.session, record.scope, 'write')),
		open = $derived(['pending', 'partially_signed'].includes(record.status));
	onMount(() => {
		if (canWrite)
			void ws.userSignatureRepo
				.get()
				.then((s) => (hasSaved = !!s))
				.catch(() => {});
	});
	async function act(fn: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await fn();
			counter = '';
			reload();
		} catch (e) {
			error = ws.message(e);
		} finally {
			busy = false;
		}
	}
	async function copy(url: string, button: HTMLElement) {
		try {
			await ws.platform.files.copyText(url);
			toast.success(ws.t('ui.ws.physio_contract.copied'));
		} catch {
			const input = button.parentElement?.querySelector('input');
			input?.focus();
			input?.select();
			toast.message(ws.t('ui.ws.physio_contract.copy_manual'));
		}
	}
	function revoke() {
		confirm = {
			title: ws.t('ui.ws.physio_contract.revoke'),
			description: ws.t('ui.ws.contract.confirm_revoke'),
			confirmLabel: ws.t('ui.ws.physio_contract.revoke'),
			destructive: true,
			onConfirm: () => act(() => ws.contractsRepo.revoke(record.id)),
		};
	}
</script>

<div class="grid min-w-0 gap-2 rounded-md border p-3 text-sm">
	{#if record.requireOtp}<p>{ws.t('ui.ws.contract.otp_active')}</p>{/if}
	{#if record.declineReason}<p><strong>{ws.t('ui.ws.contract.reason')}</strong> · {record.declineReason}</p>{/if}
	<ul class="divide-y">
		{#each record.signers as signer (signer.id)}
			<li class="flex flex-wrap items-center justify-between gap-2 py-2">
				<span class="[overflow-wrap:anywhere]">
					{signer.roleLabel} · {signer.signerName} · {ws.t(statusLabel(signer.status))}
				</span>
				{#if canWrite && open && signer.kind === 'practice' && signer.status === 'pending'}<Button
						class="min-h-11"
						variant="outline"
						onclick={() => {
							counter = signer.roleKey;
							values = {};
						}}
					>
						{ws.t('ui.ws.contract.practice_sign')}
					</Button>{/if}
			</li>{/each}
	</ul>
	{#if counter}<form
			class="grid gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void act(() =>
					ws.contractsRepo.practiceSign(record.id, {
						roleKey: counter,
						place,
						values: $state.snapshot(values),
						useSavedSignature: saved,
					}),
				);
			}}
		>
			<label>{ws.t('ui.ws.contract.place')}<Input class="min-h-11" required bind:value={place} /></label>
			{#if hasSaved}<label class="flex min-h-11 items-center gap-2">
					<input type="checkbox" bind:checked={saved} />{ws.t('ui.ws.contract.saved_signature')}
				</label>{/if}
			{#each record.fields.filter((f) => f.roleKey === counter && (!saved || f.type !== 'signature')) as f (f.id)}<FieldInput
					field={f}
					value={values[f.id]}
					change={(v) => (values[f.id] = v)}
				/>{/each}
			<Button class="min-h-11" disabled={busy} type="submit">{ws.t('ui.ws.contract.practice_sign')}</Button>
		</form>{/if}
	{#if canWrite && open}<div class="flex flex-wrap gap-2">
			<Button
				class="min-h-11"
				variant="outline"
				disabled={busy || !record.signers.some((s) => s.kind === 'external' && s.status === 'pending' && s.signerEmail)}
				onclick={() => act(() => ws.contractsRepo.remind(record.id))}
			>
				{ws.t('ui.ws.contract.remind')}
			</Button>
			<Button class="min-h-11" variant="ghost" disabled={busy} onclick={revoke}>
				{ws.t('ui.ws.physio_contract.revoke')}
			</Button>
		</div>
		{#each record.links as link (link.roleKey)}<div class="grid min-w-0 gap-1">
				<label class="grid min-w-0 gap-1">
					{ws.t('ui.ws.physio_contract.signing_link')} · {record.signers.find((s) => s.roleKey === link.roleKey)
						?.roleLabel}<Input class="min-h-11" readonly value={link.url} />
				</label>
				<Button class="min-h-11 justify-self-start" variant="outline" onclick={(e) => copy(link.url, e.currentTarget)}>
					{ws.t('ui.ws.physio_contract.copy')}
				</Button>
			</div>{/each}{/if}
	<details>
		<summary class="min-h-11 cursor-pointer py-2 font-medium">{ws.t('ui.ws.contract.timeline')}</summary>
		<ol>
			{#each record.auditEvents as event (event.id)}<li>
					{ws.i18n.dateTime(event.createdAt)} · {ws.t(`ui.ws.contract.audit_${event.eventType}`)}
				</li>{/each}
		</ol>
	</details>
	{#if error}<p class="text-destructive" role="alert">{error}</p>{/if}<ConfirmDialog bind:request={confirm} />
</div>
