<script lang="ts">
	import type { EditableValue } from './editable-value';
	import { contractText, type ContractText } from '#lib/components/contracts/translate';
	import { tick } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';

	import type { Signature } from '#lib/data/contracts/repositories';
	import SignatureCanvas from './SignatureCanvas.svelte';
	import '@fontsource/caveat/latin-400.css';
	let {
		t,
		edit,
		label,
	}: {
		t?: ContractText;
		label?: string;
		edit: EditableValue<Signature, null>;
	} = $props();
	const { value, onchange, disabled = false } = $derived(edit);
	const translate = contractText(() => t),
		uid = $props.id();
	let modal: HTMLDialogElement,
		trigger = $state<HTMLButtonElement | null>(null),
		mode = $state<'drawn' | 'typed'>('drawn'),
		name = $state(''),
		strokes = $state<{ x: number; y: number }[][]>([]),
		error = $state(false);
	async function open() {
		mode = value?.kind ?? 'drawn';
		name = value?.kind === 'typed' ? value.name : '';
		strokes = value?.kind === 'drawn' ? structuredClone($state.snapshot(value.strokes)) : [];
		error = false;
		await tick();
		modal.showModal();
	}
	function save() {
		const hasInk = strokes.some((line) => line.some((p) => Math.hypot(p.x - line[0].x, p.y - line[0].y) > 0.003));
		if (mode === 'typed' ? !name.trim() : !hasInk) {
			error = true;
			return;
		}
		onchange(
			mode === 'typed' ? { kind: 'typed', name: name.trim() } : { kind: 'drawn', strokes: $state.snapshot(strokes) },
		);
		modal.close();
	}
</script>

<Button type="button" bind:ref={trigger} {disabled} class="min-h-11" variant="outline" onclick={open}>
	{label ?? translate('ui.ws.contract.field_signature')}{#if value}
		✓{/if}
</Button>
<dialog
	bind:this={modal}
	aria-labelledby={uid + '-title'}
	onclose={() => trigger?.focus()}
	class="signature-entry m-auto max-h-[90dvh] w-[min(34rem,calc(100%-1.5rem))] max-w-full overflow-auto rounded-xl border bg-popover p-4 text-popover-foreground shadow-xl backdrop:bg-black/55"
>
	<h2 class="mb-3 text-lg font-semibold" id={uid + '-title'}>{label ?? translate('ui.ws.contract.field_signature')}</h2>
	<div class="signature-modes mb-4 flex gap-1">
		<Button
			type="button"
			class="min-h-11"
			variant={mode === 'drawn' ? 'default' : 'outline'}
			aria-pressed={mode === 'drawn'}
			onclick={() => (mode = 'drawn')}
		>
			{translate('ui.ws.contract.draw')}
		</Button>
		<Button
			type="button"
			class="min-h-11"
			variant={mode === 'typed' ? 'default' : 'outline'}
			aria-pressed={mode === 'typed'}
			onclick={() => (mode = 'typed')}
		>
			{translate('ui.ws.contract.type')}
		</Button>
	</div>
	{#if mode === 'typed'}
		<label for={uid + '-name'}>{translate('ui.ws.contract.name')}</label><Input
			class="min-h-11"
			id={uid + '-name'}
			bind:value={name}
			maxlength={120}
			autocomplete="name"
		/>
		<div
			class="mt-2 min-h-16 break-words rounded-md border bg-white px-3 py-2 text-3xl text-black"
			style:font-family="'Caveat', cursive"
		>
			{name}
		</div>
	{:else}<SignatureCanvas t={translate} bind:strokes />{/if}
	{#if error}<p role="alert" class="text-destructive">{translate('ui.ws.contract.signature_required')}</p>{/if}
	<div class="signature-actions mt-4 flex flex-wrap justify-end gap-2">
		<Button type="button" class="min-h-11" variant="outline" onclick={() => modal.close()}>
			{translate('ui.ws.cancel')}
		</Button><Button type="button" class="min-h-11" onclick={save}>{translate('ui.ws.contract.save_signature')}</Button>
	</div>
</dialog>
