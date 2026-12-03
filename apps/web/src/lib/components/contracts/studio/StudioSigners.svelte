<script lang="ts">
	import Choice from '#lib/components/common/Choice.svelte';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import type { ContractFieldType } from '@clinks/domain/contracts';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { signerToneDots } from '#lib/features/contracts/signer-tones';
	import type { Studio } from '#lib/features/contracts/studio.svelte';

	/** Who signs, in which order, and which fields each of them fills. */
	let {
		studio,
		add,
		remove,
		refresh,
	}: {
		studio: Studio;
		add: (kind: ContractFieldType, role: string) => void;
		remove: (id: string) => void;
		refresh: () => void;
	} = $props();
	const workspace = $derived(studio.workspace);
	const roles = $derived([...studio.version.signerRoles].sort((a, b) => a.order - b.order));
	const sequential = $derived(studio.meta.signingOrder === 'sequential');

	function removeSigner(key: string) {
		for (const field of studio.fieldsOf(key)) remove(field.id);
		studio.version.signerRoles = studio.version.signerRoles.filter((r) => r.key !== key);
	}
	function addSigner() {
		const key = studio.addSigner(workspace.t('ui.ws.contract.role_practice'));
		// Every signer needs a signature field; it goes into the document, the new signer stays in view.
		add('signature', key);
		studio.tab = 'signers';
	}
</script>

<div class="grid gap-4">
	<div class="grid gap-1.5" role="group" aria-labelledby="signing-order">
		<span id="signing-order" class="text-sm font-medium">{workspace.t('ui.ws.contract.order')}</span>
		<div class="inline-flex w-fit rounded-lg border bg-muted/40 p-0.5">
			{#each ['parallel', 'sequential'] as const as order (order)}<button
					type="button"
					class="min-h-8 rounded-md px-3 text-sm aria-pressed:bg-background aria-pressed:shadow-sm pointer-coarse:min-h-10"
					aria-pressed={studio.meta.signingOrder === order}
					onclick={() => (studio.meta.signingOrder = order)}
				>
					{workspace.t('ui.ws.contract.' + order)}
				</button>{/each}
		</div>
	</div>

	<ol class="grid gap-2">
		{#each roles as r, index (r.key)}
			<li class="grid gap-3 rounded-lg border bg-card p-3">
				<div class="flex items-center gap-2">
					{#if sequential}<span class="w-4 font-mono text-xs text-muted-foreground tabular-nums">{index + 1}</span>{/if}
					<span class="size-2.5 shrink-0 rounded-full {signerToneDots[studio.toneOf(r.key)]}" aria-hidden="true"></span>
					<Input
						class="h-8 min-w-0 flex-1 border-transparent font-medium shadow-none hover:border-input focus-visible:border-input"
						aria-label={workspace.t('ui.ws.contract.label')}
						required
						bind:value={r.label}
						onchange={refresh}
					/>
					{#if sequential}
						<Button
							type="button"
							variant="ghost"
							size="icon"
							class="size-8"
							disabled={index === 0}
							aria-label={workspace.t('ui.ws.contract.move_up', { name: r.label })}
							onclick={() => studio.moveSigner(r.key, -1)}
						>
							<ArrowUp class="size-4" aria-hidden="true" />
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							class="size-8"
							disabled={index === roles.length - 1}
							aria-label={workspace.t('ui.ws.contract.move_down', { name: r.label })}
							onclick={() => studio.moveSigner(r.key, 1)}
						>
							<ArrowDown class="size-4" aria-hidden="true" />
						</Button>{/if}
					{#if roles.length > 1}<Button
							type="button"
							variant="ghost"
							size="icon"
							class="size-8"
							aria-label={workspace.t('ui.ws.contract.role_delete_named', { name: r.label })}
							onclick={() => removeSigner(r.key)}
						>
							<Trash2 class="size-4" aria-hidden="true" />
						</Button>{/if}
				</div>
				<div class="grid gap-3 text-sm">
					<div class="grid gap-1.5">
						<span class="text-muted-foreground">{workspace.t('ui.ws.contract.role_kind')}</span>
						<Choice
							label={workspace.t('ui.ws.contract.role_kind')}
							value={r.kind}
							options={[
								{ value: 'external', label: workspace.t('ui.ws.contract.role_kind_external') },
								{ value: 'practice', label: workspace.t('ui.ws.contract.role_kind_practice') },
							]}
							onchange={(value) => (r.kind = value === 'practice' ? 'practice' : 'external')}
						/>
					</div>
					<label class="flex items-center gap-2">
						<Switch bind:checked={r.required} />{workspace.t('ui.ws.contract.role_required')}
					</label>
				</div>
				<div class="flex flex-wrap gap-1.5">
					{#each studio.fieldsOf(r.key) as f (f.id)}<button
							type="button"
							class="min-h-7 rounded-md bg-muted px-2 text-xs hover:bg-accent pointer-coarse:min-h-10"
							onclick={() => studio.select(f.id)}
						>
							{f.label}
						</button>{:else}<span class="text-xs text-muted-foreground">
							{workspace.t('ui.ws.contract.no_fields')}
						</span>{/each}
				</div>
			</li>
		{/each}
	</ol>
	<Button type="button" variant="outline" class="border-dashed" onclick={addSigner}>
		<Plus class="size-4" aria-hidden="true" />{workspace.t('ui.ws.contract.role_add')}
	</Button>
</div>
