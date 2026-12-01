<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import { toast } from 'svelte-sonner';
	import type { ContractTemplate, PatientContract } from '@clinks/contracts/physio-contracts';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ContractEditor from './ContractEditor.svelte';
	import ContractPdfPreview from './ContractPdfPreview.svelte';
	import { PatientContractsModel } from '#lib/features/physio/patient-contracts.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { patientId, patientName }: { patientId: string; patientName: string } = $props();
	const workspace = useWorkspace();
	const model = new PatientContractsModel(
		workspace,
		untrack(() => patientId),
	);
	const canWrite = $derived(workspace.session.can('physio.write'));
	const uid = $props.id();
	const statusKeys = {
		pending: 'ui.ws.physio_contract.pending',
		revoked: 'ui.ws.physio_contract.revoked',
		signed: 'ui.ws.physio_contract.signed',
		expired: 'ui.ws.physio_contract.expired',
	} satisfies Record<PatientContract['status'], string>;
	let confirm = $state<ConfirmRequest | null>(null);
	let input = $state<HTMLInputElement | null>(null);
	onMount(() => model.connect());
	$effect(() => {
		if (model.retryOnUpload && workspace.sync?.pendingWrites === 0) {
			model.retryOnUpload = false;
			untrack(() => void model.list.reload(true));
		}
	});

	function revoke(row: PatientContract) {
		confirm = {
			title: workspace.t('ui.ws.physio_contract.revoke'),
			description: workspace.t('ui.ws.physio_contract.revoke_help', { title: row.title }),
			confirmLabel: workspace.t('ui.ws.physio_contract.revoke'),
			destructive: true,
			onConfirm: () => model.revoke(row),
		};
	}

	function retire(template: ContractTemplate) {
		confirm = {
			title: workspace.t('ui.ws.physio_contract.retire'),
			description: workspace.t('ui.ws.physio_contract.retire_help', { title: template.title }),
			confirmLabel: workspace.t('ui.ws.physio_contract.retire'),
			destructive: true,
			onConfirm: () => model.retire(template),
		};
	}

	async function copy(url: string) {
		try {
			await workspace.platform.files.copyText(url);
			toast.success(workspace.t('ui.ws.physio_contract.copied'));
		} catch {
			input?.focus();
			input?.select();
			toast.message(workspace.t('ui.ws.physio_contract.copy_manual'));
		}
	}
</script>

<div class="space-y-3 px-1">
	{#if !workspace.remote}<p class="text-xs text-muted-foreground">{workspace.t('ui.ws.physio_contract.demo')}</p>{/if}
	{#if canWrite}
		<Button
			size="sm"
			variant="outline"
			disabled={model.list.status !== 'ready'}
			onclick={() => model.open('agreement')}
		>
			<Plus class="size-4" />{workspace.t('ui.ws.physio_contract.new')}
		</Button>
	{/if}
	<AsyncView resource={model.list}>
		{#snippet children(rows)}
			{#if rows.length}
				<ul class="divide-y">
					{#each rows as row (row.id)}
						<li class="grid min-w-0 gap-2 py-2">
							<div class="flex min-w-0 flex-wrap items-start justify-between gap-2">
								<div class="min-w-0">
									<p class="text-sm font-medium [overflow-wrap:anywhere]">{row.title}</p>
									<p class="text-muted-foreground text-xs">
										{workspace.t(statusKeys[row.status])} · {workspace.i18n.dateTime(row.signedAt ?? row.issuedAt)}
									</p>
									{#if row.status === 'pending'}<p class="text-muted-foreground text-xs">
											{workspace.t('ui.ws.physio_contract.valid_until', {
												time: workspace.i18n.dateTime(row.expiresAt),
											})}
										</p>{/if}
								</div>
								{#if row.status === 'signed'}
									<div class="flex min-w-0 flex-wrap gap-2">
										<ContractPdfPreview contract={row} />
										<Button
											size="sm"
											variant="outline"
											onclick={() => void workspace.run(() => workspace.physioContracts.download(row))}
										>
											{workspace.t('ui.ws.physio_contract.download')}
										</Button>
									</div>
								{:else if row.status === 'pending' && canWrite}
									<Button size="sm" variant="ghost" onclick={() => revoke(row)}>
										{workspace.t('ui.ws.physio_contract.revoke')}
									</Button>
								{/if}
							</div>
							{#if canWrite && model.link?.id === row.id && row.status === 'pending'}
								{@const link = model.link}
								<div class="min-w-0 space-y-2 rounded-lg border p-3">
									<FormField
										id={uid + '-link'}
										label={workspace.t('ui.ws.physio_contract.signing_link')}
										hint={workspace.t('ui.ws.physio_contract.share_help')}
									>
										<Input
											bind:ref={input}
											id={uid + '-link'}
											readonly
											value={link.url}
											onfocus={(event) => event.currentTarget.select()}
										/>
									</FormField>
									<Button size="sm" variant="outline" onclick={() => copy(link.url)}>
										<Copy class="size-4" />{workspace.t('ui.ws.physio_contract.copy')}
									</Button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}<p class="text-sm text-muted-foreground">{workspace.t('ui.ws.physio_contract.empty')}</p>{/if}
		{/snippet}
	</AsyncView>

	{#if canWrite}
		<details
			class="space-y-2"
			ontoggle={(event) => {
				if (event.currentTarget.open) void model.templates.reload();
			}}
		>
			<summary class="cursor-pointer rounded py-1.5 text-sm font-medium">
				{workspace.t('ui.ws.physio_contract.templates')}
			</summary>
			<AsyncView resource={model.templates}>
				{#snippet children(templates)}
					{#if templates.length}<ul class="divide-y">
							{#each templates as template (template.id)}
								<li class="flex flex-wrap items-center gap-2 py-1.5">
									<span class="min-w-0 flex-auto text-sm [overflow-wrap:anywhere]">{template.title}</span>
									<Button
										size="sm"
										variant="ghost"
										aria-label={workspace.t('ui.ws.physio_contract.edit_named', { title: template.title })}
										onclick={() => model.open('template', template)}
									>
										{workspace.t('ui.ws.edit')}
									</Button>
									<Button
										size="sm"
										variant="ghost"
										aria-label={workspace.t('ui.ws.physio_contract.retire_named', { title: template.title })}
										onclick={() => retire(template)}
									>
										{workspace.t('ui.ws.delete')}
									</Button>
								</li>
							{/each}
						</ul>{/if}
					<Button size="sm" variant="outline" onclick={() => model.open('template')}>
						<Plus class="size-4" />{workspace.t('ui.ws.physio_contract.new_template')}
					</Button>
				{/snippet}
			</AsyncView>
		</details>
		<ContractEditor {model} {patientName} />
		<ConfirmDialog bind:request={confirm} />
	{/if}
</div>
