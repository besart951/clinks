<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '@clinks/ui/components/ui/input';

	/** A heading that is its own text field: no frame until it is hovered or focused, named by a hidden label. */
	let {
		value = $bindable(''),
		label,
		...attributes
	}: { value?: string; label: string } & Pick<HTMLInputAttributes, 'placeholder' | 'required' | 'maxlength'> = $props();
	const id = $props.id();
</script>

<label for={id} class="sr-only">{label}</label>
<Input
	{id}
	bind:value
	{...attributes}
	class="hover:border-input h-auto min-w-0 border-transparent bg-transparent px-1.5 py-1 text-xl font-semibold shadow-none md:text-xl dark:bg-transparent"
/>
