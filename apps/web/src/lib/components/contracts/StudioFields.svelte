<script lang="ts">
	import { contractFieldTypes, type ContractFieldType } from '@clinks/domain/contracts';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { fieldLabel } from '#lib/features/contracts/access';
	import type { Studio } from '#lib/features/contracts/studio.svelte';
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
	const ws = $derived(studio.ws),
		uid = $props.id();
	let role = $state('');
	const selectedRole = $derived(
		studio.version.signerRoles.find((r) => r.key === role)?.key ?? studio.version.signerRoles[0]?.key,
	);
	function addRole() {
		const key = crypto.randomUUID();
		studio.version.signerRoles.push({
			key,
			label: ws.t('ui.ws.contract.role_practice'),
			kind: 'practice',
			order: studio.version.signerRoles.length + 1,
			required: true,
		});
		role = key;
		add('signature', key);
	}
	function deleteRole(key: string) {
		for (const field of studio.version.fields.filter((f) => f.roleKey === key)) remove(field.id);
		studio.version.signerRoles = studio.version.signerRoles.filter((r) => r.key !== key);
	}
</script>

<details class="rounded-lg border p-3">
	<summary class="min-h-11 cursor-pointer py-2 font-medium">{ws.t('ui.ws.contract.roles')}</summary>
	<div class="grid gap-3">
		{#each studio.version.signerRoles as r (r.key)}
			<fieldset class="grid min-w-0 gap-2 rounded-md border p-2 sm:grid-cols-2">
				<legend class="px-1 text-sm">{r.label}</legend>
				<label class="grid gap-1 text-sm">
					{ws.t('ui.ws.contract.label')}<Input class="min-h-11" required bind:value={r.label} onchange={refresh} />
				</label>
				<label class="grid gap-1 text-sm">
					{ws.t('ui.ws.contract.role_kind')}<select
						class="min-h-11 rounded-md border bg-background px-2"
						bind:value={r.kind}
					>
						<option value="external">{ws.t('ui.ws.contract.role_external')}</option><option value="practice">
							{ws.t('ui.ws.contract.role_practice')}
						</option>
					</select>
				</label>
				<label class="grid gap-1 text-sm">
					{ws.t('ui.ws.contract.role_order')}<Input
						class="min-h-11"
						type="number"
						min={1}
						max={100}
						bind:value={r.order}
					/>
				</label>
				<label class="flex min-h-11 items-center gap-2">
					<input type="checkbox" bind:checked={r.required} />{ws.t('ui.ws.contract.role_required')}
				</label>
				{#if studio.version.signerRoles.length > 1}<Button
						type="button"
						variant="ghost"
						class="min-h-11"
						onclick={() => deleteRole(r.key)}
					>
						{ws.t('ui.ws.contract.role_delete')}
					</Button>{/if}
			</fieldset>
		{/each}
		<Button type="button" variant="outline" class="min-h-11 justify-self-start" onclick={addRole}>
			{ws.t('ui.ws.contract.role_add')}
		</Button>
	</div>
</details>
<section class="grid min-w-0 gap-2 rounded-lg border p-3">
	<h3 class="font-medium">{ws.t('ui.ws.contract.fields')}</h3>
	<label for={uid} class="text-sm">{ws.t('ui.ws.contract.role')}</label><select
		id={uid}
		class="min-h-11 w-full rounded-md border bg-background px-2"
		value={selectedRole}
		onchange={(e) => (role = e.currentTarget.value)}
	>
		{#each studio.version.signerRoles as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
	</select>
	<div class="flex flex-wrap gap-1">
		{#each contractFieldTypes as kind (kind)}
			<button
				type="button"
				class="min-h-11 rounded-md border px-2 text-sm hover:bg-accent"
				draggable={studio.meta.kind === 'pdf_overlay'}
				ondragstart={(e) => {
					e.dataTransfer?.setData('text/x-clinks-field', kind + '|' + selectedRole);
				}}
				onclick={() => selectedRole && add(kind, selectedRole)}
			>
				{ws.t(fieldLabel(kind))}
			</button>{/each}
	</div>
	{#if studio.version.fields.length}<select
			class="min-h-11 min-w-0 rounded-md border bg-background px-2"
			aria-label={ws.t('ui.ws.contract.field')}
			bind:value={studio.selected}
		>
			<option value="">{ws.t('ui.ws.contract.select')}</option>{#each studio.version.fields as f (f.id)}<option
					value={f.id}
				>
					{f.label} · {studio.version.signerRoles.find((r) => r.key === f.roleKey)?.label}
				</option>{/each}
		</select>{/if}
	{#if studio.field}{@const f = studio.field}
		<div class="grid min-w-0 gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-2">
			<label class="grid gap-1 text-sm">
				{ws.t('ui.ws.contract.label')}<Input
					class="min-h-11"
					value={f.label}
					oninput={(e) => (f.label = e.currentTarget.value)}
					onchange={refresh}
				/>
			</label>
			<label class="grid gap-1 text-sm">
				{ws.t('ui.ws.contract.role')}<select
					class="min-h-11 rounded border bg-background px-2"
					bind:value={f.roleKey}
					onchange={refresh}
				>
					{#each studio.version.signerRoles as r (r.key)}<option value={r.key}>{r.label}</option>{/each}
				</select>
			</label>
			<label class="flex min-h-11 items-center gap-2">
				<input type="checkbox" bind:checked={f.required} />{ws.t('ui.ws.contract.required')}
			</label>
			<Button type="button" class="min-h-11" variant="ghost" onclick={() => remove(f.id)}>
				{ws.t('ui.ws.contract.remove_field')}
			</Button>
			{#if f.overlay}{#each [['xPct', 'position_x'], ['yPct', 'position_y'], ['widthPct', 'width'], ['heightPct', 'height']] as [key, label] (key)}
					<label class="grid gap-1 text-sm">
						{ws.t('ui.ws.contract.' + label)}<Input
							class="min-h-11"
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
					</label>{/each}{/if}
		</div>
	{/if}
</section>
