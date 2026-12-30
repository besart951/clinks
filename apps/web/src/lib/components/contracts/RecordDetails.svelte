<script lang="ts">
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import type { ContractDetail } from '#lib/data/contracts/repositories';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { statusLabel } from '#lib/features/contracts/access';
	import { ContractRecordActions } from '#lib/features/contracts/record-actions.svelte';
	import SigningLinks from './SigningLinks.svelte';
	import FieldInput from './FieldInput.svelte';
	import ConfirmDialog from '../common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	let { record, reload }: { record: ContractDetail; reload: () => void } = $props();
	const workspace = useWorkspace();
	let confirm = $state<ConfirmRequest | null>(null);
	const model = new ContractRecordActions(
		workspace,
		() => record,
		() => reload(),
	);
	const { busy, error } = $derived(model.action);
	onMount(() => {
		void model.checkSignature();
		return () => model.action.dispose();
	});
	function revoke() {
		confirm = {
			title: workspace.t('ui.ws.contract.revoke'),
			description: workspace.t('ui.ws.contract.confirm_revoke'),
			confirmLabel: workspace.t('ui.ws.contract.revoke'),
			destructive: true,
			onConfirm: () => model.revoke(),
		};
	}
</script>

<div class="grid min-w-0 gap-2 rounded-md border p-3 text-sm">
	{#if record.requireOtp}<p>{workspace.t('ui.ws.contract.otp_active')}</p>{/if}
	{#if record.declineReason}<p><strong>{workspace.t('ui.ws.contract.reason')}</strong> · {record.declineReason}</p>{/if}
	<div class="flex items-start gap-2">
		<ul class="min-w-0 flex-1 divide-y">
			{#each record.signers as signer (signer.id)}
				<li class="flex flex-wrap items-center justify-between gap-2 py-2">
					<span class="[overflow-wrap:anywhere]">
						{signer.roleLabel} · {signer.signerName} · {workspace.t(statusLabel(signer.status))}
					</span>
					{#if model.writable && signer.kind === 'practice' && signer.status === 'pending'}<Button
							class="min-h-11"
							variant="outline"
							disabled={busy}
							onclick={() => model.select(signer.roleKey)}
						>
							{workspace.t('ui.ws.contract.practice_sign')}
						</Button>{/if}
				</li>{/each}
		</ul>
		{#if model.writable}<div class="flex shrink-0 gap-1" role="group" aria-label={workspace.t('ui.action')}>
				<Button
					variant="ghost"
					size="icon"
					class="size-9 pointer-coarse:size-11"
					disabled={busy || !model.canRemind}
					aria-label={workspace.t('ui.ws.contract.remind')}
					title={workspace.t('ui.ws.contract.remind')}
					onclick={() => model.remind()}
				>
					<BellRing class="size-4" aria-hidden="true" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					class="text-destructive hover:text-destructive size-9 pointer-coarse:size-11"
					disabled={busy}
					aria-label={workspace.t('ui.ws.contract.revoke')}
					title={workspace.t('ui.ws.contract.revoke')}
					onclick={revoke}
				>
					<Link2Off class="size-4" aria-hidden="true" />
				</Button>
			</div>{/if}
	</div>
	{#if model.writable && model.counter}<form
			class="grid gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void model.sign();
			}}
		>
			<label>
				{workspace.t('ui.ws.contract.place')}<Input
					class="min-h-11"
					required
					disabled={busy}
					bind:value={model.place}
				/>
			</label>
			{#if model.hasSaved}<label class="flex min-h-11 items-center gap-2">
					<Switch disabled={busy} bind:checked={model.saved} />{workspace.t('ui.ws.contract.saved_signature')}
				</label>{/if}
			{#each record.fields.filter((f) => f.roleKey === model.counter && (!model.saved || f.type !== 'signature')) as f (f.id)}<FieldInput
					field={f}
					edit={{ disabled: busy, value: model.values[f.id], onchange: (v) => (model.values[f.id] = v) }}
				/>{/each}
			<Button class="min-h-11" disabled={busy} type="submit">{workspace.t('ui.ws.contract.practice_sign')}</Button>
		</form>{/if}
	{#if model.writable}
		<SigningLinks {record} />{/if}
	<details>
		<summary class="min-h-11 cursor-pointer py-2 font-medium">{workspace.t('ui.ws.contract.timeline')}</summary>
		<ol>
			{#each record.auditEvents as event (event.id)}<li>
					{workspace.i18n.dateTime(event.createdAt)} · {workspace.t(`ui.ws.contract.audit_${event.eventType}`)}
				</li>{/each}
		</ol>
	</details>
	{#if error}<p class="text-destructive" role="alert">{error}</p>{/if}<ConfirmDialog bind:request={confirm} />
</div>
