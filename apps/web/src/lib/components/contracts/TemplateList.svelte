<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Resource } from '#lib/state/resource.svelte';
	import { canAccessContracts, contractAreas, scopeLabel } from '#lib/features/contracts/access';
	import type { ContractScope } from '@clinks/domain/contracts';
	import type { TemplateDetail } from '#lib/data/contracts/repositories';
	import AsyncView from '../common/AsyncView.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';
	import TemplateStudio from './TemplateStudio.svelte';
	let { scope }: { scope?: ContractScope } = $props();
	const ws = useWorkspace();
	const list = new Resource(ws.db, [], () => ws.contractTemplatesRepo.list(scope));
	const writable = $derived(contractAreas(ws.session, 'write'));
	let editing = $state.raw<{ original?: TemplateDetail; duplicate?: boolean } | null>(null),
		busy = $state(false),
		confirm = $state<ConfirmRequest | null>(null);
	onMount(() => list.connect());
	async function edit(id: string, duplicate = false) {
		if (busy) return;
		busy = true;
		const original = await ws.run(() => ws.contractTemplatesRepo.get(id));
		busy = false;
		if (original) editing = { original, duplicate };
	}
	async function seed() {
		if (busy) return;
		busy = true;
		try {
			await ws.run(() => ws.contractTemplatesRepo.seed());
			await list.reload();
		} finally {
			busy = false;
		}
	}
	function archive(id: string, title: string) {
		confirm = {
			title: ws.t('ui.ws.physio_contract.retire'),
			description: ws.t('ui.ws.physio_contract.retire_help', { title }),
			confirmLabel: ws.t('ui.ws.physio_contract.retire'),
			destructive: true,
			onConfirm: async () => {
				await ws.run(() => ws.contractTemplatesRepo.archive(id));
				await list.reload();
			},
		};
	}
	function done() {
		editing = null;
		void list.reload();
	}
</script>

{#if editing}<TemplateStudio
		scope={scope ?? writable[0]}
		original={editing.original}
		duplicate={editing.duplicate}
		{done}
	/>
{:else}<div class="grid gap-3">
		{#if scope ? writable.includes(scope) : writable.length > 0}
			<div class="flex flex-wrap gap-2">
				<Button class="min-h-11 whitespace-normal" onclick={() => (editing = {})}>
					{ws.t('ui.ws.contract.new_template')}
				</Button>
				<Button class="min-h-11 whitespace-normal" variant="outline" disabled={busy} onclick={seed}>
					{ws.t('ui.ws.contract.seed')}
				</Button>
			</div>{/if}
		<AsyncView resource={list}>
			{#snippet children(rows)}<ul class="divide-y">
					{#each rows as t (t.id)}
						<li class="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
							<div class="min-w-0">
								<strong class="[overflow-wrap:anywhere]">{t.title}</strong>
								<p class="text-sm text-muted-foreground">
									{ws.t(scopeLabel(t.scope))} · {ws.t(`ui.ws.contract.kind_${t.kind}`)} · {ws.t(
										'ui.ws.contract.version',
										{ number: t.currentVersionNumber ?? 0 },
									)}
								</p>
							</div>
							{#if canAccessContracts(ws.session, t.scope, 'write')}<div class="flex flex-wrap gap-1">
									<Button class="min-h-11" variant="outline" disabled={busy} onclick={() => edit(t.id)}>
										{ws.t('ui.ws.edit')}
									</Button>
									<Button class="min-h-11" variant="outline" disabled={busy} onclick={() => edit(t.id, true)}>
										{ws.t('ui.ws.contract.duplicate')}
									</Button>
									<Button class="min-h-11" variant="ghost" onclick={() => archive(t.id, t.title)}>
										{ws.t('ui.ws.physio_contract.retire')}
									</Button>
								</div>{/if}
						</li>
					{:else}<li class="py-2 text-muted-foreground">{ws.t('ui.ws.contract.templates_empty')}</li>{/each}
				</ul>{/snippet}
		</AsyncView>
	</div>{/if}
<ConfirmDialog bind:request={confirm} />
