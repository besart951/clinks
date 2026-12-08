<!-- An AHV number: starts with 756 and gets its dots while typing («756.1234.5678.97»). -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '@clinks/ui/components/ui/input';
	import { formatAhv } from '@clinks/domain/formats';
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
	maxlength={16}
	placeholder="756.0000.0000.00"
	pattern={'756\\.\\d{4}\\.\\d{4}\\.\\d{2}'}
	bind:value
	{@attach formatted(formatAhv)}
/>
