<script lang="ts">
	import { type ContractText } from '#lib/features/contracts/translate';
	import type { ContractFieldDefinition, ContractFieldValue } from '@clinks/domain/contracts';
	import type { Signature } from '#lib/data/contracts/repositories';
	import { Input } from '@clinks/ui/components/ui/input';
	import SignatureEntry from './SignatureEntry.svelte';
	let {
		t,
		field,
		value,
		change,
		disabled = false,
		drawnOnly = false,
	}: {
		t?: ContractText;
		field: ContractFieldDefinition;
		value: ContractFieldValue | undefined;
		change: (v: ContractFieldValue) => void;
		disabled?: boolean;
		drawnOnly?: boolean;
	} = $props();
	const uid = $props.id();
</script>

{#if field.type === 'signature'}
	<SignatureEntry
		{drawnOnly}
		{t}
		value={typeof value === 'object' ? (value as Signature) : null}
		onchange={change}
		label={field.label}
		{disabled}
	/>
{:else if field.type === 'checkbox'}
	<label class="flex min-h-11 items-center gap-2">
		<input
			{disabled}
			type="checkbox"
			required={field.required}
			checked={value === true}
			onchange={(e) => change(e.currentTarget.checked)}
		/>{field.label}
	</label>
{:else}
	<label class="grid gap-1 text-sm" for={uid}>
		{field.label}<Input
			id={uid}
			class="min-h-11"
			type={field.type === 'date' ? 'date' : 'text'}
			required={field.required}
			{disabled}
			placeholder={field.placeholder ?? ''}
			maxlength={field.type === 'initials' ? 12 : field.type === 'place' ? 120 : 2000}
			value={typeof value === 'string' ? value : ''}
			oninput={(e) => change(e.currentTarget.value)}
		/>
	</label>
{/if}
