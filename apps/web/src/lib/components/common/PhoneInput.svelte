<!--
	A phone number with its country: Switzerland (+41) unless chosen otherwise. «079 123 45 67» becomes
	«+41 79 123 45 67» when the field is left; a number typed with + or 00 picks its country itself. Numbers from
	countries not on the list are kept as typed with their calling code.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { Input } from '@clinks/ui/components/ui/input';
	import { callingCodes, formatPhone, isCallingCountry, parsePhone, type CallingCountry } from '@clinks/domain/formats';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SearchPicker from './SearchPicker.svelte';

	let { value = $bindable(''), ...rest }: { value?: string } & Omit<HTMLInputAttributes, 'value' | 'type' | 'files'> =
		$props();
	const workspace = useWorkspace();
	let country = $state<CallingCountry>(untrack(() => parsePhone(value)?.country ?? 'CH'));
	const names = new Intl.DisplayNames([workspace.i18n.locale], { type: 'region' });
	const options = (Object.keys(callingCodes) as CallingCountry[]).map((code) => ({
		value: code,
		label: `+${callingCodes[code]} ${names.of(code) ?? code}`,
	}));

	function normalize() {
		const parsed = parsePhone(value, country);
		if (!parsed) return;
		value = formatPhone(parsed.e164);
		if (parsed.country) country = parsed.country;
	}
</script>

<div class="flex gap-1.5">
	<SearchPicker
		value={country}
		field={{
			display: `+${callingCodes[country]}`,
			label: workspace.t('ui.ws.field.phone_country'),
			class: 'w-20 shrink-0',
		}}
		source={{ options }}
		onchange={(next) => {
			if (isCallingCountry(next)) country = next;
			normalize();
		}}
	/>
	<Input autocomplete="off" {...rest} type="tel" inputmode="tel" bind:value onblur={normalize} class="min-w-0 flex-1" />
</div>
