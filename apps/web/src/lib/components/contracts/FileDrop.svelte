<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		label,
		accept,
		choose,
		disabled = false,
	}: { label: string; accept: string; choose: (f: File) => void; disabled?: boolean } = $props();
	const uid = $props.id(),
		workspace = useWorkspace();
	let over = $state(false);
</script>

<div
	class="relative min-w-0 rounded-lg border border-dashed px-3 py-2 focus-within:ring-2 focus-within:ring-ring"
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
		class="absolute inset-0 h-full min-h-11 w-full cursor-pointer opacity-0"
		onchange={(e) => {
			const f = e.currentTarget.files?.[0];
			e.currentTarget.value = '';
			if (f) choose(f);
		}}
	/>
	<span class="text-xs text-muted-foreground">{workspace.t('ui.ws.contract.file_drop')}</span>
</div>
