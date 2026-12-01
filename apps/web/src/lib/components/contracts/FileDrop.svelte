<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		label,
		accept,
		choose,
		disabled = false,
	}: { label: string; accept: string; choose: (f: File) => void; disabled?: boolean } = $props();
	const uid = $props.id(),
		ws = useWorkspace();
	let over = $state(false);
</script>

<div
	class="min-w-0 rounded-lg border border-dashed px-3 py-2"
	class:bg-accent={over}
	role="group"
	aria-label={label}
	ondragover={(e) => {
		e.preventDefault();
		over = true;
	}}
	ondragleave={() => (over = false)}
	ondrop={(e) => {
		e.preventDefault();
		over = false;
		const f = e.dataTransfer?.files[0];
		if (f && !disabled) choose(f);
	}}
>
	<label for={uid} class="block text-sm font-medium">{label}</label>
	<input
		id={uid}
		type="file"
		{accept}
		{disabled}
		class="mt-1 min-h-11 w-full min-w-0 max-w-full text-sm file:mr-2 file:rounded file:border file:px-2 file:py-1"
		onchange={(e) => {
			const f = e.currentTarget.files?.[0];
			e.currentTarget.value = '';
			if (f) choose(f);
		}}
	/>
	<span class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.file_drop')}</span>
</div>
