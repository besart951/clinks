<!-- An IBAN in blocks of four capitals while typing («CH93 0076 2011 6238 5295 7»). -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '@clinks/ui/components/ui/input';
	import { formatIban } from '@clinks/domain/formats';
	import { formatted } from '#lib/platform/formatted';

	let { value = $bindable(''), ...rest }: { value?: string } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> =
		$props();
</script>

<Input
	{...rest}
	type="text"
	autocomplete="off"
	autocapitalize="characters"
	autocorrect="off"
	spellcheck={false}
	maxlength={42}
	bind:value
	{@attach formatted(formatIban)}
/>
