<!-- A GLN: thirteen digits, anything else is dropped while typing. -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '@clinks/ui/components/ui/input';
	import { formatGln } from '@clinks/domain/formats';
	import { formatted } from '#lib/platform/formatted';

	let { value = $bindable(''), ...rest }: { value?: string } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> =
		$props();
</script>

<Input
	{...rest}
	type="text"
	inputmode="numeric"
	autocomplete="off"
	spellcheck={false}
	maxlength={13}
	placeholder="76…"
	bind:value
	{@attach formatted(formatGln)}
/>
