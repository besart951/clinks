<script lang="ts">
	import { InlineEditor, type InlineSave } from '@clinks/ui/kit/inline-edit';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';
	import { untrack } from 'svelte';

	/** Free text (notes, descriptions) edited in place: click to edit, Ctrl/Cmd+Enter or blur saves, Escape restores. */
	let {
		text,
		onsave,
		readonly = false,
		reveal,
	}: {
		text: { value: string; placeholder: string; label: string };
		onsave: InlineSave;
		readonly?: boolean;
		/** Opened from «Feld hinzufügen»: starts editing, and says when the text was left empty again. */
		reveal?: SectionReveal;
	} = $props();

	const workspace = useWorkspace();
	const editor = new InlineEditor((value) => onsave(value));
	let pending = untrack(() => reveal);
	if (pending?.start) editor.start('');

	/** Once editing ends, a text just opened from the menu hides again if it stayed empty. */
	function settle() {
		if (!pending || editor.editing) return;
		pending.done(text.value.trim() !== '' || editor.draft.trim() !== '');
		pending = undefined;
	}

	function begin() {
		if (!readonly) editor.start(text.value);
	}

	async function blurCommit() {
		if (!(await editor.commit())) editor.cancel();
		settle();
	}

	function keydown(event: KeyboardEvent) {
		editor.keydown(event, true);
		settle();
	}
</script>

{#if editor.editing}
	<textarea
		class="bg-field ring-ring min-h-24 w-full resize-y rounded-md px-2 py-1.5 text-sm leading-relaxed ring-1 outline-none focus-visible:outline-none"
		aria-label={text.label}
		placeholder={text.placeholder}
		bind:value={editor.draft}
		onkeydown={keydown}
		onblur={blurCommit}
		{@attach (node) => node.focus()}></textarea>
{:else}
	<div
		class="-mx-1 rounded-md px-2 py-1.5 text-sm leading-relaxed whitespace-pre-wrap {readonly
			? ''
			: 'hover:bg-field cursor-text hover:shadow-[0_0_0_1px_var(--input)]'} {text.value ? '' : 'text-muted-foreground'}"
		role="button"
		tabindex={readonly ? -1 : 0}
		aria-disabled={readonly ? 'true' : undefined}
		aria-label={text.label}
		title={readonly ? undefined : workspace.t('ui.ws.inline.edit_hint')}
		onclick={begin}
		onkeydown={(event) => (event.key === 'Enter' ? (event.preventDefault(), begin()) : undefined)}
	>
		{text.value || text.placeholder}
	</div>
{/if}
