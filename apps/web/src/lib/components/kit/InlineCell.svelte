<!--
	A table cell's value that edits in place: text with a pen (on hover or focus, always on touch); a click turns it
	into an input, Enter or leaving saves, Escape restores. Read-only it is plain text, hidden it is empty.
-->
<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import { InlineEditor, type FieldMode } from '@clinks/ui/kit/inline-edit';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		cell,
		onsave,
	}: {
		cell: { value: string; label: string; mode?: FieldMode; maxlength?: number };
		onsave: (value: string) => unknown;
	} = $props();
	const workspace = useWorkspace();
	const editor = new InlineEditor((value) => onsave(value));
	const empty = $derived(workspace.t('ui.ws.inline.empty'));
</script>

{#if cell.mode === 'readonly'}
	<span class="text-sm">{cell.value || empty}</span>
{:else if cell.mode !== 'hidden'}
	{#if editor.editing}
		<input
			class="bg-field ring-ring h-7 max-md:h-11 w-full max-w-56 rounded-md px-1.5 text-sm ring-1 outline-none"
			aria-label={cell.label}
			maxlength={cell.maxlength}
			bind:value={editor.draft}
			onkeydown={(event) => editor.keydown(event)}
			onblur={() => editor.commit()}
			{@attach (input) => {
				input.focus();
				input.select();
			}}
		/>
	{:else}
		<button
			type="button"
			class="touch-target hover:bg-field group/cell inline-flex max-w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-start text-sm hover:shadow-[0_0_0_1px_var(--input)]"
			aria-label={workspace.t('ui.ws.inline.edit_value', { field: cell.label, value: cell.value || empty })}
			onclick={() => editor.start(cell.value)}
		>
			<span class="truncate {cell.value ? '' : 'text-muted-foreground'}">{cell.value || empty}</span>
			<Pencil
				class="text-muted-foreground size-3 shrink-0 opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 pointer-coarse:opacity-100"
				aria-hidden="true"
			/>
		</button>
	{/if}
{/if}
