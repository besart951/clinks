<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Clock3 from '@lucide/svelte/icons/clock-3';

	import FieldInput from './FieldInput.svelte';
	import type { GuestSigning } from '#lib/features/contracts/guest-signing.svelte';
	import type { ContractFieldDefinition } from '@clinks/domain/contracts';
	let { model: m, field }: { model: GuestSigning; field: ContractFieldDefinition } = $props();
	const role = $derived(m.ready?.signerRoles.find((s) => s.roleKey === field.roleKey));
	const own = $derived(m.ready?.roleKey === field.roleKey);
	const value = $derived(own ? m.values[field.id] : m.ready?.otherValues[field.id]);
</script>

<div class="guest-field" class:mine={own} data-sign-field={field.id}>
	<small class="flex items-center gap-1.5 font-medium leading-5">
		{#if own}<Pencil class="size-3.5 shrink-0" aria-hidden="true" />{:else}<Clock3
				class="size-3.5 shrink-0"
				aria-hidden="true"
			/>{/if}
		{role?.roleLabel ?? field.roleKey}{field.required ? ' · ' + m.lang.t('ui.ws.guest_sign.required') : ''}
	</small>
	{#if own}
		<FieldInput
			t={m.lang.t}
			{field}
			edit={{ value, disabled: m.busy || !!m.retry, onchange: (v) => m.change(field, v) }}
		/>
		{#if (field.type === 'signature' || field.type === 'initials') && value && m.ready?.fields.some((f) => f.id !== field.id && f.roleKey === field.roleKey && f.type === field.type && !m.values[f.id])}
			<button type="button" class="secondary" onclick={() => m.reuse(field)}>
				{m.lang.t('ui.ws.guest_sign.reuse')}
			</button>
		{/if}
	{:else}<b>{field.label}</b><span>
			{role?.status === 'signed'
				? m.lang.t('ui.ws.guest_sign.other_signed')
				: m.lang.t('ui.ws.guest_sign.waiting_for', { role: role?.roleLabel ?? field.roleKey })}
		</span>
		{#if typeof value === 'string'}<span>{value}</span>{:else if value === true}<span>
				✓
			</span>{:else if value && typeof value === 'object'}
			{#if value.kind === 'typed'}<span style:font-family="'Caveat', cursive">{value.name}</span>
			{:else}<svg viewBox="0 0 300 100" width="150" role="img" aria-label={field.label}>
					{#each value.strokes as stroke, i (i)}<polyline
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							points={stroke.map((p) => p.x * 300 + ',' + p.y * 100).join(' ')}
						/>{/each}
				</svg>{/if}
		{/if}{/if}
</div>
