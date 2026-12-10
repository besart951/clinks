<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import Chip from './Chip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * Optional named values as chips: a filled one shows «Label · value» and opens an inline editor, an empty one is a
	 * dashed «+ Label» trigger. Only the field being edited takes room, so a form with many optional fields stays calm.
	 */
	type Property = { key: string; label: string; value: string | undefined };
	let {
		items,
		onchange,
		maxlength = 240,
		disabled = false,
	}: {
		items: Property[];
		onchange: (key: string, value: string | undefined) => void;
		maxlength?: number;
		disabled?: boolean;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let editing = $state<{ key: string; text: string } | null>(null);
	const current = $derived(items.find((item) => item.key === editing?.key));

	async function open(item: Property) {
		editing = { key: item.key, text: item.value ?? '' };
		await tick();
		document.getElementById(uid + '-input')?.focus();
	}
	function commit() {
		if (!editing) return;
		const text = editing.text.trim();
		onchange(editing.key, text || undefined);
		editing = null;
	}
	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			editing = null;
		}
		// Not while an input method composes a word: Enter then confirms the word, not the field.
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			commit();
		}
	}
</script>

<div class="flex min-w-0 flex-wrap items-center gap-1.5">
	{#each items as item (item.key)}
		{#if editing?.key === item.key}{:else if item.value}<Chip
				{disabled}
				openLabel={workspace.t('ui.ws.editorial.chip_edit', { label: item.label, value: item.value })}
				removeLabel={workspace.t('ui.ws.editorial.chip_remove', { label: item.label })}
				onopen={() => open(item)}
				onremove={() => onchange(item.key, undefined)}
			>
				<span class="text-muted-foreground">{item.label}</span> · {item.value}
			</Chip>{:else}<button
				type="button"
				class="text-muted-foreground hover:text-foreground hover:border-foreground/40 inline-flex min-h-7 items-center gap-1 rounded-full border border-dashed px-2.5 text-xs"
				aria-label={workspace.t('ui.ws.editorial.chip_add', { label: item.label })}
				{disabled}
				onclick={() => open(item)}
			>
				<Plus class="size-3" aria-hidden="true" />{item.label}
			</button>{/if}
	{/each}
	{#if editing && current}
		<div class="flex w-full min-w-0 items-center gap-1 sm:w-auto">
			<label for="{uid}-input" class="sr-only">{current.label}</label>
			<InputGroup.Root class="h-8 min-w-0 flex-1 sm:w-72 sm:flex-none">
				<InputGroup.Addon class="text-xs">{current.label}</InputGroup.Addon>
				<InputGroup.Input id="{uid}-input" bind:value={editing.text} {maxlength} onkeydown={keydown} />
			</InputGroup.Root>
			<Button type="button" size="icon-sm" aria-label={workspace.t('ui.ws.editorial.apply')} onclick={commit}>
				<Check />
			</Button>
			<Button
				type="button"
				size="icon-sm"
				variant="ghost"
				aria-label={workspace.t('ui.ws.cancel')}
				onclick={() => (editing = null)}
			>
				<X />
			</Button>
		</div>
	{/if}
</div>
