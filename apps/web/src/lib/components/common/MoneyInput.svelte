<!--
	An amount in francs: «CHF» in front, right-aligned, accepts «1234,5» or «1'234.50» and shows «1’234.50» once the
	field is left. The bound value is in Rappen (`null` while empty or unreadable).
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import { formatChf, parseChf } from '@clinks/domain/formats';
	import type { Rappen } from '@clinks/domain/records';

	let {
		value = $bindable(null),
		...rest
	}: { value?: Rappen | null } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> = $props();
	let draft = $state<string | null>(null);
	const shown = $derived(draft ?? (value === null ? '' : formatChf(value)));
</script>

<InputGroup.Root>
	<InputGroup.Addon><InputGroup.Text>CHF</InputGroup.Text></InputGroup.Addon>
	<InputGroup.Input
		{...rest}
		type="text"
		inputmode="decimal"
		autocomplete="off"
		class="text-right tabular-nums"
		value={shown}
		oninput={(event) => {
			draft = event.currentTarget.value;
			value = parseChf(draft);
		}}
		onblur={() => (draft = null)}
	/>
</InputGroup.Root>
