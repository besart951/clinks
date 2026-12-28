<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { field, label, disabled }: { field: HTMLTextAreaElement | null; label: string; disabled: boolean } = $props();
	const workspace = useWorkspace();
	const prompts = ['observation', 'intervention', 'progress'] as const;
	let inserted = false;

	function insert(heading: string) {
		if (!field || field.readOnly || disabled || !workspace.session.can('spitex.write')) return;
		// Insert at the active edge of a selection without deleting the selected text.
		const at = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
		const before = at && field.value[at - 1] !== '\n' ? '\n' : '';
		const after = at < field.value.length && field.value[at] !== '\n' ? '\n' : '';
		const prefix = before + heading + ' – ';
		field.setRangeText(prefix + after, at, at, 'end');
		field.setSelectionRange(at + prefix.length, at + prefix.length);
		// setRangeText does not fire input. Keep bind:value and the normal validation path in sync.
		field.dispatchEvent(new Event('input', { bubbles: true }));
		inserted = true;
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger {disabled}>
		{#snippet child({ props })}
			<button
				{...props}
				type="button"
				aria-label={workspace.t('ui.ws.spitex.prompt_for', { field: label })}
				class="touch-target text-primary hover:bg-accent inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium pointer-coarse:min-h-10"
			>
				<Plus aria-hidden="true" class="size-3.5" />{workspace.t('ui.ws.spitex.prompt')}
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content
		align="end"
		onCloseAutoFocus={(event) => {
			if (!inserted) return;
			inserted = false;
			event.preventDefault();
			field?.focus();
		}}
	>
		{#each prompts as prompt (prompt)}
			{@const title = workspace.t(`ui.ws.spitex.${prompt}`)}
			<DropdownMenu.Item onclick={() => insert(title)}>{title}</DropdownMenu.Item>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
