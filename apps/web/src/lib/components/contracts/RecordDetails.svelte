<script lang="ts">
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import Link2Off from '@lucide/svelte/icons/link-2-off';
	import type { ContractDetail } from '#lib/data/contracts/repositories';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { canAccessContracts, statusLabel } from '#lib/features/contracts/access';
	import type { ContractFieldValues } from '@clinks/domain/contracts';
	import FieldInput from './FieldInput.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';
	let { record, reload }: { record: ContractDetail; reload: () => void } = $props();
	const workspace = useWorkspace();
	let confirm = $state<ConfirmRequest | null>(null),
		counter = $state(''),
		place = $state(''),
		saved = $state(false),
		hasSaved = $state(false),
		values = $state<ContractFieldValues>({}),
		error = $state(''),
		busy = $state(false),
		copied = $state('');
	const id = $props.id();
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;
	const canWrite = $derived(canAccessContracts(workspace.session, record.scope, 'write')),
		open = $derived(['pending', 'partially_signed'].includes(record.status));
	onMount(() => {
		if (canWrite)
			void workspace.userSignatureRepo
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
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	async function copy(url: string, fieldId: string) {
		try {
			await workspace.platform.files.copyText(url);
			copied = fieldId;
			toast.success(workspace.t('ui.ws.contract.copied'));
			// A second click restarts the two seconds instead of stacking timers.
			clearTimeout(copiedTimer);
			copiedTimer = setTimeout(() => (copied = ''), 2000);
		} catch {
			// No clipboard access: mark the link, so one key press copies it.
			const input = document.getElementById(fieldId);
			if (input instanceof HTMLInputElement) {
				input.focus();
				input.select();
			}
			toast.message(workspace.t('ui.ws.contract.copy_manual'));
		}
	}
	function revoke() {
		confirm = {
			title: workspace.t('ui.ws.contract.revoke'),
			description: workspace.t('ui.ws.contract.confirm_revoke'),
			confirmLabel: workspace.t('ui.ws.contract.revoke'),
			destructive: true,
			onConfirm: () => act(() => workspace.contractsRepo.revoke(record.id)),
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
					{#if canWrite && open && signer.kind === 'practice' && signer.status === 'pending'}<Button
							class="min-h-11"
							variant="outline"
							onclick={() => {
								counter = signer.roleKey;
								values = {};
							}}
						>
							{workspace.t('ui.ws.contract.practice_sign')}
						</Button>{/if}
				</li>{/each}
		</ul>
		{#if canWrite && open}<div class="flex shrink-0 gap-1" role="group" aria-label={workspace.t('ui.action')}>
				<Button
					variant="ghost"
					size="icon"
					class="size-9 pointer-coarse:size-11"
					disabled={busy ||
						!record.signers.some((s) => s.kind === 'external' && s.status === 'pending' && s.signerEmail)}
					aria-label={workspace.t('ui.ws.contract.remind')}
					title={workspace.t('ui.ws.contract.remind')}
					onclick={() => act(() => workspace.contractsRepo.remind(record.id))}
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
	{#if counter}<form
			class="grid gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void act(() =>
					workspace.contractsRepo.practiceSign(record.id, {
						roleKey: counter,
						place,
						values: $state.snapshot(values),
						useSavedSignature: saved,
					}),
				);
			}}
		>
			<label>{workspace.t('ui.ws.contract.place')}<Input class="min-h-11" required bind:value={place} /></label>
			{#if hasSaved}<label class="flex min-h-11 items-center gap-2">
					<Switch bind:checked={saved} />{workspace.t('ui.ws.contract.saved_signature')}
				</label>{/if}
			{#each record.fields.filter((f) => f.roleKey === counter && (!saved || f.type !== 'signature')) as f (f.id)}<FieldInput
					field={f}
					value={values[f.id]}
					change={(v) => (values[f.id] = v)}
				/>{/each}
			<Button class="min-h-11" disabled={busy} type="submit">{workspace.t('ui.ws.contract.practice_sign')}</Button>
		</form>{/if}
	{#if canWrite && open}
		{#each record.links as link (link.roleKey)}{@const fieldId = `${id}-${link.roleKey}`}
			<div class="grid min-w-0 gap-1">
				<label for={fieldId}>
					{workspace.t('ui.ws.contract.signing_link')} · {record.signers.find((s) => s.roleKey === link.roleKey)
						?.roleLabel}
				</label>
				<InputGroup.Root class="min-h-11">
					<InputGroup.Input id={fieldId} readonly value={link.url} onfocus={(event) => event.currentTarget.select()} />
					<InputGroup.Addon align="inline-end">
						<InputGroup.Button
							size="icon-sm"
							aria-label={workspace.t('ui.ws.contract.copy_signing_link')}
							title={workspace.t('ui.ws.contract.copy_signing_link')}
							onclick={() => copy(link.url, fieldId)}
						>
							{#if copied === fieldId}<Check class="size-4" aria-hidden="true" />{:else}<Copy
									class="size-4"
									aria-hidden="true"
								/>{/if}
						</InputGroup.Button>
					</InputGroup.Addon>
				</InputGroup.Root>
			</div>{/each}{/if}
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
