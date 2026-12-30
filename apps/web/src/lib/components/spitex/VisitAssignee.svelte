<script lang="ts">
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import Choice from '../common/Choice.svelte';

	let {
		staff,
		value = $bindable(''),
		label,
		placeholder,
	}: { staff: Person[]; value: string; label: string; placeholder: string } = $props();
	const uid = $props.id();
</script>

<div class="grid min-w-0 grid-cols-1 content-start gap-1">
	<label for={uid}>{label}</label>
	<Choice
		field={{
			id: uid,
			class:
				'w-full min-w-0 text-start data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none [&>span]:whitespace-normal [&>span]:wrap-anywhere',
			placeholder,
		}}
		bind:value
		options={staff.map((p) => ({ value: p.id, label: p.name }))}
	/>
</div>
