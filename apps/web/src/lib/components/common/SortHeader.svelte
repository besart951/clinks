<!--
	A sortable column heading: the column's name as a button that sorts the list by it. Goes inside `Table.Head`,
	which carries `aria-sort` for the active column.
-->
<script lang="ts">
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';

	let {
		label,
		active,
		descending = false,
		onsort,
	}: { label: string; active: boolean; descending?: boolean; onsort: () => void } = $props();
</script>

<button
	type="button"
	class="hover:text-foreground -mx-1 inline-flex items-center gap-1 rounded px-1 max-md:min-h-11 max-md:min-w-11 {active
		? 'text-foreground'
		: ''}"
	onclick={onsort}
>
	{label}
	{#if active}
		{#if descending}<ArrowDown class="size-3.5" aria-hidden="true" />{:else}<ArrowUp
				class="size-3.5"
				aria-hidden="true"
			/>{/if}
	{/if}
</button>
