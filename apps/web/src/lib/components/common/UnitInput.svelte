<!--
	A whole number with its unit after it, e.g. «30 Tage»: the field reads digits only and binds a number (`null`
	while empty), so «Tage» is not typed or parsed.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';

	let {
		value = $bindable(null),
		unit,
		...rest
	}: { value?: number | null; unit: string } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> = $props();
</script>

<InputGroup.Root>
	<InputGroup.Input
		{...rest}
		type="text"
		inputmode="numeric"
		autocomplete="off"
		class="text-right tabular-nums"
		value={value ?? ''}
		oninput={(event) => {
			const digits = event.currentTarget.value.replace(/\D/gu, '');
			if (digits !== event.currentTarget.value) event.currentTarget.value = digits;
			value = digits === '' ? null : Number(digits);
		}}
	/>
	<InputGroup.Addon align="inline-end"><InputGroup.Text>{unit}</InputGroup.Text></InputGroup.Addon>
</InputGroup.Root>
