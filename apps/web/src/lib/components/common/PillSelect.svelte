<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { Component } from 'svelte';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';

	/** A choice that is changed seldom, as a small pill that opens a menu (language, status). */
	let {
		label,
		value,
		options,
		onchange,
		disabled = false,
		id,
		icon: Icon,
	}: {
		label: string;
		value: string;
		options: { value: string; label: string }[];
		onchange: (value: string) => void;
		disabled?: boolean;
		id?: string;
		icon?: Component<{ class?: string }>;
	} = $props();
	const current = $derived(options.find((option) => option.value === value)?.label ?? value);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger {disabled}>
		{#snippet child({ props })}<Button
				{...props}
				{id}
				variant="secondary"
				size="xs"
				class="rounded-full"
				aria-label="{label}: {current}"
			>
				{#if Icon}<Icon class="text-muted-foreground" />{/if}{current}<ChevronDown class="text-muted-foreground" />
			</Button>{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="start" class="w-48">
		<DropdownMenu.Label class="text-muted-foreground text-xs">{label}</DropdownMenu.Label>
		<DropdownMenu.RadioGroup bind:value={() => value, (next) => next && next !== value && onchange(next)}>
			{#each options as option (option.value)}
				<DropdownMenu.RadioItem value={option.value} closeOnSelect>{option.label}</DropdownMenu.RadioItem>
			{/each}
		</DropdownMenu.RadioGroup>
	</DropdownMenu.Content>
</DropdownMenu.Root>
