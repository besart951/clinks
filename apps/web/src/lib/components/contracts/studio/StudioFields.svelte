<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import { contractFieldTypes, type ContractFieldType } from '@clinks/domain/contracts';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { fieldLabel } from '#lib/features/contracts/access';
	import { signerToneDots } from '#lib/features/contracts/signer-tones';
	import type { Studio } from '#lib/features/contracts/studio.svelte';

	/** The selected field's settings, every field of the template, and adding one for a signer. */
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
	const workspace = useWorkspace(),
		uid = $props.id();
	let role = $state('');
	const forRole = $derived(
		studio.version.signerRoles.find((r) => r.key === role)?.key ?? studio.version.signerRoles[0]?.key,
	);
	const overlay = $derived(studio.meta.kind === 'pdf_overlay');
	const roleLabel = (key: string) => studio.version.signerRoles.find((r) => r.key === key)?.label ?? '';
</script>

<div class="grid gap-5">
	{#if studio.field}{@const f = studio.field}
		<section class="grid gap-3 rounded-lg border bg-card p-3" aria-labelledby="{uid}-selected">
			<h3 id="{uid}-selected" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.selected_field')}</h3>
			<label class="grid gap-1.5 text-sm font-medium">
				{workspace.t('ui.ws.contract.label')}<Input
					value={f.label}
					oninput={(e) => (f.label = e.currentTarget.value)}
					onchange={refresh}
				/>
			</label>
			<label class="grid gap-1.5 text-sm font-medium">
				{workspace.t('ui.ws.contract.filled_by')}<Choice
					field={{ label: workspace.t('ui.ws.contract.filled_by') }}
					value={f.roleKey}
					options={studio.version.signerRoles.map((r) => ({ value: r.key, label: r.label }))}
					onchange={(value) => {
						f.roleKey = value;
						refresh();
					}}
				/>
			</label>
			<label class="flex items-center gap-2 text-sm">
				<Switch bind:checked={f.required} />{workspace.t('ui.ws.contract.required')}
			</label>
			{#if f.overlay}<div class="grid grid-cols-2 gap-2">
					{#each [['xPct', 'position_x'], ['yPct', 'position_y'], ['widthPct', 'width'], ['heightPct', 'height']] as [key, label] (key)}
						<label class="grid gap-1 text-xs">
							{workspace.t('ui.ws.contract.' + label)}<Input
								type="number"
								min={0}
								max={100}
								step={0.1}
								value={f.overlay[key as 'xPct']}
								onchange={(e) => {
									const next = e.currentTarget.valueAsNumber;
									if (Number.isFinite(next) && f.overlay) f.overlay = { ...f.overlay, [key]: next };
								}}
							/>
						</label>{/each}
				</div>{/if}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="justify-self-start text-destructive hover:text-destructive"
				onclick={() => remove(f.id)}
			>
				{workspace.t('ui.ws.contract.remove_field')}
			</Button>
		</section>
	{:else}
		<p class="text-sm text-muted-foreground">{workspace.t('ui.ws.contract.choose_field_hint')}</p>
	{/if}

	<section class="grid gap-1" aria-labelledby="{uid}-all">
		<h3 id="{uid}-all" class="mb-1 text-xs text-muted-foreground">{workspace.t('ui.ws.contract.all_fields')}</h3>
		{#each studio.version.fields as f (f.id)}<button
				type="button"
				class="flex min-h-9 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent aria-pressed:bg-accent pointer-coarse:min-h-11"
				aria-pressed={studio.selected === f.id}
				onclick={() => studio.select(f.id)}
			>
				<span class="size-2 shrink-0 rounded-full {signerToneDots[studio.toneOf(f.roleKey)]}" aria-hidden="true"></span>
				<span class="min-w-0 flex-1 truncate">{f.label}</span>
				<span class="text-xs text-muted-foreground">{roleLabel(f.roleKey)}</span>
			</button>{:else}<p class="text-sm text-muted-foreground">{workspace.t('ui.ws.contract.no_fields')}</p>{/each}
	</section>

	<section class="grid gap-2" aria-labelledby="{uid}-add">
		<h3 id="{uid}-add" class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.field_add')}</h3>
		<label class="flex items-center gap-2 text-sm">
			<span class="text-muted-foreground">{workspace.t('ui.ws.contract.for_signer')}</span>
			<Choice
				field={{ class: 'min-w-0 flex-1', size: 'sm', label: workspace.t('ui.ws.contract.filled_by') }}
				value={forRole}
				options={studio.version.signerRoles.map((r) => ({ value: r.key, label: r.label }))}
				onchange={(value) => (role = value)}
			/>
		</label>
		<div class="flex flex-wrap gap-1.5">
			{#each contractFieldTypes as kind (kind)}<Button
					type="button"
					variant="outline"
					size="sm"
					draggable={overlay}
					ondragstart={(e) => e.dataTransfer?.setData('text/x-clinks-field', kind + '|' + forRole)}
					onclick={() => forRole && add(kind, forRole)}
				>
					{workspace.t(fieldLabel(kind))}
				</Button>{/each}
		</div>
		{#if overlay}<p class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.placing')}</p>{/if}
	</section>
</div>
