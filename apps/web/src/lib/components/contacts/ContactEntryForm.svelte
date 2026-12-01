<script lang="ts" module>
	import type { EntryEditor } from '#lib/features/contacts/entry-editor.svelte';

	/** What the form shell needs of an entry editor, whatever it edits. */
	export type EntryFormEditor = Pick<EntryEditor<string, unknown>, 'target' | 'busy' | 'submit' | 'close'>;
</script>

<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The form of one entry in a list (a contact point, an address): the fields come from the list, the form saves,
	 * cancels with Escape and puts the focus where the keyboard goes on.
	 */
	let {
		editor,
		label,
		returnTo,
		children,
	}: {
		editor: EntryFormEditor;
		/** Names the form for screen readers: «Kontaktpunkt hinzufügen». */
		label: string;
		/** The id of the control that gets the focus back when the form closes. */
		returnTo: string;
		children: Snippet;
	} = $props();
	const workspace = useWorkspace();
	const adding = $derived(editor.target === 'new');

	/** A new entry starts at its first choice, an edited one at its value. */
	function focusStart(form: HTMLFormElement) {
		const first = form.querySelector<HTMLElement>(editor.target === 'new' ? 'button, input' : 'input');
		first?.focus({ preventScroll: true });
		form.scrollIntoView({ block: 'nearest' });
	}

	async function leave() {
		await tick();
		document.getElementById(returnTo)?.focus();
	}

	function cancel() {
		editor.close();
		void leave();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		if (await editor.submit()) return leave();
		// The form does not use the browser's validation: the first field with an error gets the focus here.
		await tick();
		form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}

	function keydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		event.preventDefault();
		cancel();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (The form only hears Escape from its own fields, to cancel like the in-place rows do.) -->
<form
	class="grid min-w-0 grid-cols-1 gap-3 py-1.5"
	aria-label={label}
	onsubmit={submit}
	onkeydown={keydown}
	novalidate
	{@attach focusStart}
>
	{@render children()}
	<div class="flex flex-wrap justify-end gap-2">
		<Button type="button" variant="ghost" onclick={cancel}>{workspace.t('ui.ws.cancel')}</Button>
		<Button type="submit" disabled={editor.busy}>
			{workspace.t(adding ? 'ui.ws.entry.add' : 'ui.save')}
		</Button>
	</div>
</form>
