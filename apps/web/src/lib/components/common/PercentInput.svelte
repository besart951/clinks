<!-- A percentage with «%» after it; comma or point. The bound value is in hundredths (810 = 8.1 %). -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import { formatPercent, parsePercent } from '@clinks/domain/formats';

	let {
		value = $bindable(null),
		...rest
	}: { value?: number | null } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> = $props();
	let draft = $state<string | null>(null);
	const shown = $derived(draft ?? (value === null ? '' : formatPercent(value)));
</script>

<InputGroup.Root>
	<InputGroup.Input
		{...rest}
		type="text"
		inputmode="decimal"
		autocomplete="off"
		class="text-right tabular-nums"
		value={shown}
		oninput={(event) => {
			draft = event.currentTarget.value;
			value = parsePercent(draft);
		}}
		onblur={() => (draft = null)}
	/>
	<InputGroup.Addon align="inline-end"><InputGroup.Text>%</InputGroup.Text></InputGroup.Addon>
</InputGroup.Root>
