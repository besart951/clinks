<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import * as Popover from '@clinks/ui/components/ui/popover';
	import { labelColors, type LabelColor } from '@clinks/domain/contact-labels';
	import { labelColorNames, labelSwatches } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A colour swatch that opens the eight label colours. */
	let { value, label, onchange }: { value: LabelColor; label: string; onchange: (color: LabelColor) => void } =
		$props();
	const workspace = useWorkspace();
	let open = $state(false);
</script>

<Popover.Root bind:open>
	<Popover.Trigger
		class="touch-target hover:bg-accent grid size-8 shrink-0 place-items-center rounded-md pointer-coarse:size-10"
		aria-label="{label}: {workspace.t(labelColorNames[value])}"
	>
		<span class="size-4 rounded-full {labelSwatches[value]}"></span>
	</Popover.Trigger>
	<Popover.Content class="w-auto p-2" align="start">
		<div class="grid grid-cols-4 gap-1" role="radiogroup" aria-label={label}>
			{#each labelColors as color (color)}
				<button
					type="button"
					role="radio"
					aria-checked={color === value}
					aria-label={workspace.t(labelColorNames[color])}
					title={workspace.t(labelColorNames[color])}
					class="touch-target hover:bg-accent grid size-9 place-items-center rounded-md"
					onclick={() => {
						onchange(color);
						open = false;
					}}
				>
					<span class="grid size-5 place-items-center rounded-full text-white {labelSwatches[color]}">
						{#if color === value}<Check class="size-3" aria-hidden="true" />{/if}
					</span>
				</button>
			{/each}
		</div>
	</Popover.Content>
</Popover.Root>
